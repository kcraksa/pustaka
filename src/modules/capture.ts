import { chromium, type Browser } from 'playwright-core'
import { z } from 'zod'
import { assertCan, canEditApp, type CurrentUser } from '@/lib/access'
import { db } from '@/lib/db'
import { AppError, badRequest, notFound } from '@/lib/errors'
import { shootFull } from './page-shot'
import { uploadVersion } from './screens'

/** Jendela Chrome hanya masuk akal kalau Pustaka jalan di laptop pemakainya. */
export const canOpenWindow = process.env.NODE_ENV !== 'production'
/** Di server harus dinyalakan sengaja lewat CHROME_PATH. */
export const canShoot = canOpenWindow || !!process.env.CHROME_PATH

export const captureInput = z.object({ from: z.enum(['url', 'open', 'window']), url: z.string().trim().max(2000).optional(), size: z.enum(['laptop', 'hp']).default('laptop') })
const SIZE = { laptop: { width: 1440, height: 900 }, hp: { width: 390, height: 844 } }

const LINK_LOCAL = /^(169\.254\.|\[fe[89ab]|\[fd00:ec2:|\[::ffff:a9fe:|metadata\.)/i
const LOOPBACK = /^(localhost$|.*\.localhost$|127\.|0\.|\[::1?\]$|\[::ffff:7f)/i
const forbiddenHost = (h: string, production: boolean) => LINK_LOCAL.test(h) || (production && LOOPBACK.test(h))

/** Server hanya membuka alamat staging yang didaftarkan admin, supaya tidak bisa dipakai mengintip jaringan dalam. */
export function pageUrl(base: string | null, raw: string | undefined, production = process.env.NODE_ENV === 'production'): string {
  if (!base) throw badRequest('Add this app’s staging address first.')
  let u: URL
  try { u = new URL(raw ?? '') } catch { throw badRequest('The address is not complete. Copy it from your browser, including https://') }
  const home = new URL(base)
  if (u.origin !== home.origin || u.username || u.password) throw badRequest(`The address must be on ${home.origin}, this app’s staging address.`)
  if (forbiddenHost(u.hostname, production)) throw badRequest('The server is not allowed to open this address.')
  if (/\/(:|\{|\[|%7B|%5B)/i.test(u.pathname + u.hash)) throw badRequest('Replace parts like :id with a real one, e.g. /orders/1.')
  return u.href
}

// Lewat globalThis supaya jendela yang terbuka tidak hilang saat kode dimuat ulang di `next dev`.
const g = globalThis as { pustakaWindows?: Map<number, Browser>; pustakaTurn?: Promise<unknown> }
const windows: Map<number, Browser> = (g.pustakaWindows ??= new Map())
// ponytail: satu pemotretan pada satu waktu di seluruh proses, karena Chrome boros memori. Pakai kolam browser bila antreannya terasa.
function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const next = (g.pustakaTurn ?? Promise.resolve()).then(fn, fn)
  g.pustakaTurn = next.catch(() => {})
  return next
}

const launch = (headless: boolean) => chromium.launch({ headless, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }) })
  .catch((e: Error) => { console.error(e); throw new AppError(503, 'NO_BROWSER', headless ? 'Chrome was not found on the computer running Pustaka. Install it, or upload an image.' : 'Could not open Chrome on the computer running Pustaka.') })
const lastPage = (userId: number) => windows.get(userId)?.contexts().flatMap((c) => c.pages()).at(-1)

export async function captureScreen(user: CurrentUser, screenId: number, body: unknown) {
  const input = captureInput.parse(body)
  const screen = await db.screen.findUnique({ where: { id: screenId }, include: { app: true } })
  if (!screen) throw notFound('Page not found.')
  assertCan(canEditApp(user, screen.appId), 'You are not an editor of this app.')
  if (!canShoot) throw new AppError(503, 'NO_BROWSER', 'Taking screenshots is turned off on this server.')
  const save = async (page: Parameters<typeof shootFull>[0]) => {
    const { image, positions, found, elements } = await shootFull(page)
    const v = await uploadVersion(user, screenId, image, positions, elements)
    return { id: v.id, versionNo: v.versionNo, found }
  }

  if (input.from !== 'url' && !canOpenWindow) throw badRequest('The Chrome window only works when Pustaka runs on your laptop.')
  if (input.from === 'open') {
    const url = pageUrl(screen.app.baseUrl, input.url)
    let page = lastPage(user.id)
    if (!page) {
      const browser = await launch(false)
      windows.set(user.id, browser)
      browser.on('disconnected', () => { if (windows.get(user.id) === browser) windows.delete(user.id) })
      page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
    }
    // Halaman yang gagal dibuka tetap terlihat di jendelanya.
    await page.goto(url, { waitUntil: 'commit', timeout: 15_000 }).catch(() => {})
    await page.bringToFront()
    return { opened: true }
  }
  if (input.from === 'window') return inTurn(async () => {
    const page = lastPage(user.id)
    if (!page) throw badRequest('The Chrome window was closed. Open it again.')
    pageUrl(screen.app.baseUrl, page.url())
    return save(page)
  })

  const url = pageUrl(screen.app.baseUrl, input.url)
  return inTurn(async () => {
    const browser = await launch(true)
    try {
      const context = await browser.newContext({ viewport: SIZE[input.size], serviceWorkers: 'block', acceptDownloads: false, ...(input.size === 'hp' && { isMobile: true, hasTouch: true }) })
      const production = process.env.NODE_ENV === 'production'
      await context.route((u) => forbiddenHost(u.hostname, production), (r) => r.abort())
      const page = await context.newPage()
      const res = await page.goto(url, { waitUntil: 'load', timeout: 30_000 }).catch(() => { throw badRequest('Could not open the page. Check the address, your VPN, or whether staging is down.') })
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {})
      await page.evaluate(() => document.fonts.ready.then(() => {}))
      await page.waitForTimeout(400)
      const at = new URL(page.url()), want = new URL(url), clean = (p: string) => p.replace(/\/+$/, '')
      // Dialihkan berarti yang terpotret nanti halaman lain, biasanya login.
      if (at.origin !== want.origin || clean(at.pathname) !== clean(want.pathname) || res?.status() === 401 || res?.status() === 403)
        throw new AppError(409, 'NEEDS_LOGIN', `This page needs you to sign in${at.href === want.href ? '' : `: it went to ${at.origin === want.origin ? '' : at.host}${at.pathname}`}.`)
      if (res && res.status() >= 400) throw badRequest(`Staging answered ${res.status()} for this address.`)
      return await save(page)
    } finally {
      await browser.close()
    }
  })
}

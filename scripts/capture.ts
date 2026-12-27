/**
 * Ambil screenshot dan posisi tanda dari staging. Jalan di laptop editor.
 * Login staging disimpan di berkas lokal (--auth) dan tidak pernah dikirim ke Pustaka.
 *
 *   pnpm capture --staging https://staging.x --login
 *   PUSTAKA_TOKEN=… pnpm capture --pustaka https://pustaka.x --staging https://staging.x --screens 12:/orders/new,13:/orders/1
 */
import { existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { chromium } from '@playwright/test'
import { shootFull } from '../src/modules/page-shot'

const { values: a } = parseArgs({
  options: {
    pustaka: { type: 'string' }, staging: { type: 'string' }, screens: { type: 'string' }, auth: { type: 'string', default: '.auth-staging.json' },
    login: { type: 'boolean', default: false }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, wait: { type: 'string', default: '1000' }, channel: { type: 'string' },
  },
})
const stop = (m: string): never => { console.error(m); process.exit(1) }
const staging = a.staging ?? stop('Set --staging to the staging address.')
const browser = await chromium.launch({ headless: !a.login, channel: a.channel })

if (a.login) {
  const context = await browser.newContext()
  await (await context.newPage()).goto(staging)
  console.log('Sign in, in that browser window, then press Enter here.')
  await new Promise((r) => process.stdin.once('data', r))
  await context.storageState({ path: a.auth })
  await browser.close()
  console.log(`Session saved in ${a.auth}. Do not commit it.`)
  process.exit(0)
}

const pustaka = a.pustaka ?? stop('Set --pustaka to the Pustaka address.')
const token = process.env.PUSTAKA_TOKEN ?? stop('Set PUSTAKA_TOKEN. Create it on the page, under “Command line”.')
const screens = (a.screens ?? stop('Set --screens, e.g. 12:/orders/new')).split(',').map((s) => {
  const m = s.match(/^(\d+):(\/.*)$/) ?? stop(`"${s}" could not be read. Use id:/address`)
  if (/\/[:{[]/.test(m[2])) stop(`Replace the parameters in ${m[2]} with a real id, e.g. /orders/1`)
  return { id: m[1], route: m[2] }
})
const context = await browser.newContext({ viewport: { width: Number(a.width), height: Number(a.height) }, storageState: existsSync(a.auth!) ? a.auth : undefined })
const page = await context.newPage()
// tsx menyisipkan pemanggilan __name ke fungsi yang dikirim ke browser.
await page.addInitScript({ content: 'globalThis.__name = (f) => f' })
let failed = 0
for (const s of screens) {
  try {
    const res = await page.goto(new URL(s.route, staging).href, { waitUntil: 'load' })
    if (res && !res.ok()) throw new Error(`staging answered ${res.status()}`)
    // Dialihkan ke halaman login berarti gambar yang terambil salah.
    if (new URL(page.url()).pathname !== new URL(s.route, staging).pathname) throw new Error(`went to ${new URL(page.url()).pathname}; the staging session may have ended, run again with --login`)
    await page.waitForTimeout(Number(a.wait))
    const { image, positions, elements } = await shootFull(page)
    const form = new FormData()
    form.set('file', new Blob([new Uint8Array(image)], { type: 'image/jpeg' }), 'screen.jpg')
    form.set('positions', JSON.stringify(positions))
    form.set('elements', JSON.stringify(elements))
    const up = await fetch(new URL(`/api/screens/${s.id}/versions`, pustaka), { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form })
    const body = (await up.json().catch(() => ({}))) as { message?: string; versionNo?: number }
    if (!up.ok) throw new Error(body.message ?? `Pustaka answered ${up.status}`)
    console.log(`${s.route}: version ${body.versionNo} sent, ${Object.keys(positions).length} elements found. Check it at ${new URL(`/screens/${s.id}`, pustaka)}`)
  } catch (e) {
    failed++
    console.error(`${s.route}: failed. ${(e as Error).message}`)
  }
}
await browser.close()
process.exit(failed ? 1 : 0)

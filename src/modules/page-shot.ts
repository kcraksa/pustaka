import type { Page } from 'playwright-core'

/** Gambar WebP paling tinggi 16383 piksel. */
const MAX_H = 15_000

export type Found = { label: string; kind: 'button' | 'field'; testId: string | null; x: number; y: number; w: number; h: number }
/** Semua yang bisa dicocokkan dengan tanda; `texts` adalah tulisan yang tampil, tidak pernah isi field. */
export type PageElement = { kind: 'button' | 'field' | 'section'; texts: string[]; names: string[]; testId: string | null; row: boolean; x: number; y: number; w: number; h: number }
type Box = { x: number; y: number; w: number; h: number }

/**
 * Potret satu halaman penuh. Pilihan fullPage bawaan hanya memanjangkan dokumen, sedangkan banyak aplikasi
 * menggulung isinya di dalam kotak setinggi layar. Karena itu jendelanya ikut ditinggikan sampai semua isi terlihat.
 */
export async function shootFull(page: Page) {
  const view = page.viewportSize() ?? { width: 1280, height: 720 }
  try {
    // Memancing gambar dan daftar yang baru dimuat saat digulung.
    await page.evaluate(async (max) => {
      for (let y = 0; y < Math.min(document.documentElement.scrollHeight, max); y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)) }
      scrollTo(0, 0)
    }, MAX_H)
    let height = view.height, last = Infinity
    for (let i = 0; i < 5 && height < MAX_H; i++) {
      const hidden = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll<HTMLElement>('body, body *')]
        .filter((e) => e.scrollHeight - e.clientHeight > 1 && e.clientHeight >= innerHeight * 0.5 && /auto|scroll|overlay/.test(getComputedStyle(e).overflowY))
        .map((e) => e.scrollHeight - e.clientHeight)))
      // Tidak mengecil berarti tingginya tidak mengikuti jendela; meninggikan lagi hanya menambah ruang kosong.
      if (hidden <= 1 || hidden >= last) break
      last = hidden
      height = Math.min(MAX_H, height + hidden)
      await page.setViewportSize({ width: view.width, height })
      await page.waitForTimeout(300)
    }
    // Sisanya: kotak lebar dengan tinggi tetap, misalnya tabel di dalam dialog.
    await page.evaluate(() => {
      for (const e of document.querySelectorAll<HTMLElement>('body *')) {
        if (e.scrollHeight - e.clientHeight <= 1 || e.clientWidth < innerWidth * 0.4 || e.matches('textarea, select') || !/auto|scroll|overlay/.test(getComputedStyle(e).overflowY)) continue
        e.dataset.pustakaStyle = e.getAttribute('style') ?? ''
        e.style.setProperty('height', 'auto', 'important'); e.style.setProperty('max-height', 'none', 'important'); e.style.setProperty('overflow-y', 'visible', 'important')
      }
    })
    const seen = await page.evaluate((max) => {
      const W = document.documentElement.scrollWidth, H = Math.min(document.documentElement.scrollHeight, max)
      const pct = (v: number, m: number) => Math.round(Math.min(Math.max((v / m) * 100, 0), 100) * 100) / 100
      const box = (el: Element) => {
        const r = el.getBoundingClientRect(), x = pct(r.left + scrollX, W), y = pct(r.top + scrollY, H)
        return r.width && r.height && r.top + scrollY < H ? { x, y, w: Math.min(pct(r.width, W), 100 - x), h: Math.min(pct(r.height, H), 100 - y) } : null
      }
      const positions: Record<string, { x: number; y: number; w: number; h: number }> = {}
      for (const el of document.querySelectorAll<HTMLElement>('[data-testid]')) {
        const id = el.dataset.testid!, b = box(el)
        if (b && id && id.length <= 200 && !(id in positions)) positions[id] = b
      }
      const found = []
      for (const el of document.querySelectorAll<HTMLElement>('button, [role=button], input:not([type=hidden]), select, textarea, [role=combobox]')) {
        const b = box(el)
        if (!b || found.length >= 80 || !el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) || el.parentElement?.closest('button, [role=button]')) continue
        const f = el as HTMLInputElement
        const button = el.matches('button, [role=button], input[type=submit], input[type=button]') && !el.matches('[role=combobox]')
        // Isi field tidak pernah diambil: bisa berupa data asli.
        const label = (el.getAttribute('aria-label') || [...(f.labels ?? [])].map((l) => l.innerText).join(' ') || (button ? el.innerText || f.value : '') || f.placeholder || el.title || f.name || '').replace(/\s+/g, ' ').trim().slice(0, 80)
        if (label) found.push({ ...b, label, kind: button ? 'button' as const : 'field' as const, testId: el.dataset.testid?.slice(0, 200) || null })
      }
      const elements: { kind: 'button' | 'field' | 'section'; texts: string[]; names: string[]; testId: string | null; row: boolean; x: number; y: number; w: number; h: number }[] = []
      // Ikon berbentuk font menulis namanya sebagai teks, misalnya "person Akun Personal".
      const bare = (el: Element) => { const c = el.cloneNode(true) as Element; c.querySelectorAll('[aria-hidden=true], i, svg, style, script').forEach((x) => x.remove()); return c.textContent }
      const HEADS = 'h1, h2, h3, h4, h5, h6, legend, caption, [role=heading]'
      for (const el of document.querySelectorAll<HTMLElement>(`button, a[href], [role=button], [role=tab], [role=link], [role=menuitem], [role=switch], summary, input:not([type=hidden]), select, textarea, [role=combobox], ${HEADS}`)) {
        if (elements.length >= 1500) break
        if (!el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue
        const f = el as HTMLInputElement
        const kind = el.matches(HEADS) ? 'section' as const : el.matches('input:not([type=submit]):not([type=button]), select, textarea, [role=combobox], [role=switch]') ? 'field' as const : 'button' as const
        // Judul mewakili bagiannya, asalkan bagian itu memang hanya punya satu judul.
        const area = kind === 'section' ? el.closest('section, article, form, fieldset, table, [role=region], [role=dialog], dialog') : null
        const at = area && area.querySelectorAll(HEADS).length === 1 ? area : el, size = at.getBoundingClientRect(), b = box(at)
        // Judul khusus pembaca layar biasanya kotak 1 piksel; tidak ada yang bisa ditunjuk di gambar.
        if (!b || size.width < 4 || size.height < 4) continue
        // Id yang dipakai berkali-kali membuat browser memberi semua labelnya ke field pertama.
        const twins = !!el.id && document.querySelectorAll(`[id="${CSS.escape(el.id)}"]`).length > 1
        const labels = [...(f.labels ?? [])].filter((l) => !twins || l.contains(el)).map((l) => { const c = l.cloneNode(true) as HTMLElement; c.querySelectorAll('select, textarea').forEach((x) => x.remove()); return c.textContent })
        const by = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => id && document.getElementById(id)?.textContent)
        const texts = [el.getAttribute('aria-label'), ...labels, ...by, kind === 'field' ? null : el.innerText, kind === 'field' ? null : bare(el), el.matches('input[type=submit], input[type=button]') ? f.value : null, f.placeholder, el.title, el.querySelector('img')?.alt]
          .filter((t): t is string => !!t?.trim()).map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 200))
        // Banyak form menaruh labelnya sebagai teks biasa di dekat input, tanpa <label>.
        if (kind === 'field' && !texts.length) for (let p = el.parentElement; p && p.querySelectorAll('input:not([type=hidden]), select, textarea').length === 1; p = p.parentElement) {
          const near = p.innerText.split('\n').map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean)
          if (near.length) { texts.push(...near.slice(0, 3).map((t) => t.slice(0, 200))); break }
        }
        const names = [el.getAttribute('name'), el.id].filter((n): n is string => !!n && n.length <= 200)
        if (texts.length || names.length) elements.push({ ...b, kind, texts: [...new Set(texts)].slice(0, 8), names, testId: el.dataset.testid?.slice(0, 200) || null, row: !!el.closest('tr, li, [role=row], [role=listitem]') })
      }
      return { W, H, positions, found, elements }
    }, MAX_H)
    // Chrome sesekali menolak memotret ("Unable to capture screenshot"); coba sekali lagi.
    const shoot = () => page.screenshot({ fullPage: true, clip: { x: 0, y: 0, width: seen.W, height: seen.H }, type: 'jpeg', quality: 88, animations: 'disabled' })
    const image = await shoot().catch(shoot)
    return { image, positions: seen.positions as Record<string, Box>, found: seen.found as Found[], elements: seen.elements as PageElement[] }
  } finally {
    // Jendela yang sedang dipakai orang dikembalikan seperti semula.
    await page.evaluate(() => {
      for (const e of document.querySelectorAll<HTMLElement>('[data-pustaka-style]')) {
        if (e.dataset.pustakaStyle) e.setAttribute('style', e.dataset.pustakaStyle); else e.removeAttribute('style')
        delete e.dataset.pustakaStyle
      }
    }).catch(() => {})
    await page.setViewportSize(view).catch(() => {})
  }
}

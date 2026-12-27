import { z } from 'zod'

const pct = z.number().min(0).max(100)
export const elementsSchema = z.array(z.object({
  kind: z.enum(['button', 'field', 'section']), texts: z.array(z.string().max(200)).max(8), names: z.array(z.string().max(200)).max(2), testId: z.string().max(200).nullable(), row: z.boolean(),
  x: pct, y: pct, w: pct, h: pct,
})).max(1500)
export type Elements = z.infer<typeof elementsSchema>
type Box = { x: number; y: number; w: number; h: number }
type Target = { id: number; kind: string; testId: string | null; matchText: string | null; matchName: string | null }

/** "Email *" dan "email:" dianggap sama. */
const clean = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase().replace(/[\s*:]+$/, '')
const inside = (a: Box, b: Box) => a.x >= b.x - 0.1 && a.y >= b.y - 0.1 && a.x + a.w <= b.x + b.w + 0.1 && a.y + a.h <= b.y + b.h + 0.1

/** Satu elemen yang pasti, atau tidak sama sekali. */
function only(list: Elements): Elements[number] | undefined {
  // Pembungkus dan isinya, misalnya combobox dan input di dalamnya, adalah elemen yang sama.
  const outer = list.filter((a, i) => !list.some((b, k) => k !== i && inside(a, b) && (!inside(b, a) || k < i)))
  // Tombol yang berulang di setiap baris dicatat sekali; baris pertama mewakilinya.
  return outer.length === 1 || (outer.length > 1 && outer.every((e) => e.row)) ? outer[0] : undefined
}

/** Urutan: data-testid, atribut name atau id, lalu tulisan yang tampil. Yang meragukan dibiarkan untuk ditempatkan orang. */
export function matchMarkers(markers: Target[], byTestId: Record<string, Box>, elements: Elements): Map<number, Box> {
  const out = new Map<number, Box>()
  const used = new Set<string>()
  for (const m of markers) if (m.testId && Object.hasOwn(byTestId, m.testId)) { const { x, y, w, h } = byTestId[m.testId]; out.set(m.id, { x, y, w, h }); used.add(m.testId) }
  const free = elements.filter((e) => !e.testId || !used.has(e.testId))
  const claims = new Map<Elements[number], number[]>()
  for (const m of markers) {
    if (out.has(m.id)) continue
    const text = m.matchText && clean(m.matchText)
    const find = (pool: Elements) => {
      const named = m.matchName ? pool.filter((e) => e.names.includes(m.matchName!)) : []
      const worded = text ? pool.filter((e) => e.texts.some((t) => clean(t) === text)) : []
      return only(named.filter((e) => worded.includes(e))) ?? only(named) ?? only(worded)
    }
    const hit = find(free.filter((e) => e.kind === m.kind)) ?? find(free)
    if (hit) claims.set(hit, [...(claims.get(hit) ?? []), m.id])
  }
  // Dua tanda menunjuk elemen yang sama: salah satunya pasti sedang tidak tampil, dan tidak bisa ditebak yang mana.
  for (const [{ x, y, w, h }, ids] of claims) if (ids.length === 1) out.set(ids[0], { x, y, w, h })
  return out
}

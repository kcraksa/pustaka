/** Versi seragam sebuah path; dipakai untuk mencari dan untuk mencegah API ganda (BR-02). */
export function normalizePath(raw: string): string {
  const path = raw.trim().replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0]
  const parts = path.split('/').filter(Boolean).map((s) => {
    const isParam = /^:.+|^\{.*\}$|^\[.+\]$|^\$\{.+\}$/.test(s)
    const isId = /^\d+$/.test(s) || /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s)
    return isParam || isId ? '{}' : s.toLowerCase()
  })
  return '/' + parts.join('/')
}

/** Karakter khusus LIKE dijadikan huruf biasa; Prisma tidak melakukannya untuk contains/startsWith. */
export const likeEscape = (s: string) => s.replace(/[\\%_]/g, '\\$&')

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
export type Method = (typeof METHODS)[number]

/** "POST /orders/*" -> { method: 'POST', key: '/orders' }; null bila bukan path. */
export function parsePathQuery(q: string): { method?: Method; key: string } | null {
  const m = q.trim().match(new RegExp(`^(?:(${METHODS.join('|')})\\s+)?((?:https?://|/).*)$`, 'i'))
  if (!m) return null
  return { method: m[1]?.toUpperCase() as Method | undefined, key: normalizePath(m[2].replace(/\/\*+$/, '')) }
}

/** Path itu sendiri dan turunannya, di service maupun gateway. "/orders-report" bukan turunan "/orders". */
export function pathWhere(key: string) {
  const under = likeEscape(key === '/' ? '/' : key + '/')
  return { OR: [{ pathKey: key }, { pathKey: { startsWith: under } }, { gatewayKey: key }, { gatewayKey: { startsWith: under } }] }
}

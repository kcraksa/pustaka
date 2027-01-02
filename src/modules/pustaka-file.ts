import { z } from 'zod'
import { badRequest, tooLarge } from '@/lib/errors'
import { METHODS, normalizePath, type Method } from './path'

/** Bentuk pustaka.json yang ditulis AI di repo aplikasi. Longgar di pinggir: yang tidak dikenal dibuang, yang kepanjangan dipotong. */
const cut = (v: unknown, max: number) => { const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : ''; return s.length > max ? `${s.slice(0, max - 1)}…` : s || null }
const opt = (max: number) => z.preprocess((v) => cut(v, max), z.string().nullable())
const req = (max: number) => z.preprocess((v) => cut(v, max) ?? undefined, z.string({ error: 'wajib diisi' }))
const many = <T extends z.ZodType>(t: T) => z.preprocess((v) => v ?? [], z.array(t))
/** "order-staging" dan "order-uat-010" adalah service order juga. */
export const stripEnv = (s: string) => s.replace(/[-_.](staging|stg|development|dev|uat|qa|sit|testing|test|sandbox|preprod|production|prod)([-_]?\d+)?$/i, '') || s
/** "order", "order-service", dan "order-staging" dianggap sama saat dicari. */
export const serviceKey = (s: string) => stripEnv(s.trim().toLowerCase()).replace(/[-_](service|svc|api)$/, '')
const svcCode = req(100).transform(stripEnv)
const access = many(z.object({ name: req(200), access: z.enum(['yes', 'no']) }))
const body = z.unknown().optional().transform((v) => (v == null || v === '' || (typeof v === 'object' && !Object.keys(v).length) ? null : typeof v === 'string' ? v : JSON.stringify(v, null, 2)))
/** AI sering menulis alamat API dengan bentuk lain: "GET /x" saja, atau method dan path terpisah. */
const asCall = (v: unknown) => {
  if (typeof v === 'string') return { endpoint: v }
  const o = v as Record<string, unknown> | null
  const path = o?.path ?? o?.url
  return o && typeof o === 'object' && !o.endpoint && typeof path === 'string' ? { ...o, endpoint: /^[a-z]+\s/i.test(path) ? path : `${o.method ?? ''} ${path}`.trim() } : v
}
const callTo = z.object({ service: opt(100).transform((v) => v && stripEnv(v)), endpoint: opt(520) })

const step = z.object({
  type: z.enum(['rule', 'call', 'read', 'write', 'publish', 'external']), description: opt(500), table: opt(200), columns: many(req(200)),
  endpoint: z.preprocess(asCall, callTo.nullish()), event: opt(200), isAsync: z.boolean().catch(false), onFailure: opt(500),
})
const marker = z.object({
  label: req(200), kind: z.enum(['section', 'button', 'field', 'other']).catch('other'), description: opt(800), testId: opt(200),
  match: z.object({ text: opt(200), name: opt(200) }).nullish(), visibleWhen: opt(150),
  field: z.object({ validation: opt(1000), requestName: opt(200), column: opt(401) }).nullish(),
  usages: many(z.preprocess(asCall, callTo.extend({ trigger: z.enum(['load', 'click', 'type', 'submit', 'interval']).catch('click') }))), roles: access,
})
const ROWS = {
  roles: z.object({ name: req(200) }),
  services: z.object({ code: svcCode, label: opt(200), ownerTeam: opt(200) }),
  tables: z.object({ service: svcCode, name: req(200), label: opt(200), columns: many(z.object({ name: req(200), label: opt(200) })) }),
  events: z.object({ service: svcCode, name: req(200), label: opt(200), topic: opt(200), payload: body }),
  endpoints: z.object({
    // Frontend biasanya tidak tahu nama service-nya.
    service: opt(100).transform((v) => v && stripEnv(v)), method: z.preprocess((v) => (typeof v === 'string' ? v.toUpperCase() : v), z.enum(METHODS)), path: req(500), gatewayPath: opt(500), label: opt(200), request: body, response: body,
    errors: many(z.object({ httpStatus: z.coerce.number().int().min(100).max(599), meaning: req(500), userSees: opt(500) })), steps: many(step),
  }),
  consumers: z.object({ event: req(200), service: svcCode, subscription: opt(200), steps: many(step) }),
  screens: z.object({ name: req(200), route: req(500), markers: many(marker) }),
  flows: z.object({
    name: req(200), goal: opt(1000), startCondition: opt(500), endCondition: opt(500), roles: access,
    steps: many(z.object({ key: req(40), screen: req(500), label: opt(200), markerRefs: many(req(420)) })), branches: many(z.object({ from: req(40), condition: req(500), to: opt(40), result: opt(500) })),
  }),
  unknown: z.object({ about: opt(300), reason: opt(500), source: opt(300) }),
}
type Rows = { [K in keyof typeof ROWS]: z.infer<(typeof ROWS)[K]>[] }
export type PustakaFile = Rows & { apps: { code: string; name: string | null }[]; bad: string[] }
export type FileStep = z.infer<typeof step>
export type FileMarker = z.infer<typeof marker>

/** Hash adalah bagian dari route di sebagian aplikasi, sedangkan normalizePath membuangnya. */
export const routeKey = (r: string) => (r.includes('#') ? r.toLowerCase() : normalizePath(r))
export const low = (s: string) => s.trim().toLowerCase()
export const markerRef = (m: {kind: string; label: string; testId?: string | null; match?: {name?: string | null} | null}) => `${m.kind}:${m.testId ? `test:${m.testId}` : m.match?.name ? `name:${m.match.name}` : `label:${low(m.label)}`}`
/** "${API_URL}/orders/${order.id}?x=1" -> "/orders/:id" */
export function cleanPath(raw: string): string {
  const p = raw.trim().replace(/^https?:\/\/[^/]+/i, '').replace(/^(\$\{[^}]*\}|\{\{[^}]*\}\}|\{[^}]*\}|[A-Z][A-Z0-9_]{2,})(?=\/)/, '')
    .replace(/\$\{([^}]*)\}/g, (_, e: string) => `:${e.match(/\w+(?=\W*$)/)?.[0] ?? 'param'}`).split(/[?#]/)[0]
  return /^[\w-]+\//.test(p) ? `/${p}` : p
}
/** NextAuth: dilayani frontend itu sendiri, dengan atau tanpa base path. */
export const isNextAuth = (path: string) => /^(\/[^/]+)?\/api\/auth(\/|$)/i.test(path)
/** Kebiasaan di gateway: bagian pertama adalah nama service. "/order-staging/api/v2/x" -> service order, path "/api/v2/x". */
export function byPrefix(path: string): { service: string; path: string; gateway: string } | null {
  const [first, ...rest] = path.split('/').filter(Boolean)
  // "/api/…" dan "/v1/…" tidak menyebut service.
  if (!first || /^(api|rest|graphql|public|v\d+)$/i.test(first) || normalizePath(first) === '/{}' || isNextAuth(path)) return null
  if (!rest.some((s) => normalizePath(s) !== '/{}')) return null
  const service = stripEnv(first.toLowerCase())
  return { service, path: `/${rest.join('/')}`, gateway: `/${service}/${rest.join('/')}` }
}
export const gatewayKey = (path: string) => normalizePath(byPrefix(path)?.gateway ?? path)
export function parseCall(raw: string | null | undefined): { method: Method; path: string; key: string } | null {
  const m = raw?.replace(/[`'"]/g, '').trim().match(new RegExp(`^(${METHODS.join('|')})[\\s:]+(.+)$`, 'i'))
  if (!m) return null
  const path = cleanPath(m[2])
  return /^\/\S*$/.test(path) ? { method: m[1].toUpperCase() as Method, path: path.slice(0, 500), key: normalizePath(path) } : null
}

/** Beberapa berkas digabung, supaya hasil dari repo frontend dan backend bisa masuk sekaligus. */
export function readFiles(texts: string[]): PustakaFile {
  if (texts.reduce((n, t) => n + Buffer.byteLength(t), 0) > 10 * 1024 * 1024) throw tooLarge('The files are larger than 10 MB in total.')
  const out = { apps: [], bad: [], ...Object.fromEntries(Object.keys(ROWS).map((k) => [k, []])) } as unknown as PustakaFile
  for (const text of texts) {
    let doc: any
    try { doc = JSON.parse(text.replace(/^\uFEFF/, '')) } catch (e) { throw badRequest(`This is not valid JSON: ${(e as Error).message}`) }
    if (!doc || typeof doc !== 'object' || !Object.keys(ROWS).some((k) => k !== 'unknown' && Array.isArray(doc[k]))) throw badRequest(doc?.openapi || doc?.swagger ? 'This is an OpenAPI file. Use Import OpenAPI on the APIs page.' : 'This is not a pustaka.json file: it has no pages, APIs, or tables.')
    const code = cut(doc.app?.code, 50)
    if (code) out.apps.push({ code, name: cut(doc.app?.name, 200) })
    for (const [k, schema] of Object.entries(ROWS)) for (const [i, row] of (Array.isArray(doc[k]) ? doc[k] : []).entries()) {
      const r = schema.safeParse(row)
      if (r.success) (out as any)[k].push(r.data)
      // Satu baris rusak tidak menggagalkan sisanya.
      else out.bad.push(`${k}[${i}]${cut(row?.name ?? row?.path ?? row?.code, 80) ? ` ${cut(row?.name ?? row?.path ?? row?.code, 80)}` : ''}: ${r.error.issues[0].path.join('.')} ${r.error.issues[0].message}`)
    }
  }
  out.roles = uniq(out.roles, (r) => low(r.name))
  out.services = uniq(out.services, (s) => low(s.code))
  out.events = uniq(out.events, (e) => low(e.name))
  out.endpoints = uniq(out.endpoints, (e) => `${low(e.service ?? '')} ${e.method} ${normalizePath(e.path)}`)
  out.consumers = uniq(out.consumers, (c) => low(`${c.event} ${c.service} ${c.subscription}`))
  out.flows = uniq(out.flows, (f) => low(f.name))
  // Layar yang sama bisa muncul di beberapa berkas bila repo-nya dikerjakan per modul.
  out.screens = uniq(out.screens, (s) => routeKey(s.route), (a, b) => a.markers.push(...b.markers.filter((m) => !a.markers.some((x) => low(x.label) === low(m.label) && x.kind === m.kind))))
  return out
}
function uniq<T>(rows: T[], key: (r: T) => string, merge?: (a: T, b: T) => void): T[] {
  const m = new Map<string, T>()
  for (const r of rows) { const old = m.get(key(r)); if (!old) m.set(key(r), r); else merge?.(old, r) }
  return [...m.values()]
}

import { parse } from 'yaml'
import { z } from 'zod'
import { assertCan, canEditShared, type CurrentUser } from '@/lib/access'
import { db, inTx } from '@/lib/db'
import { badRequest, conflict, tooLarge } from '@/lib/errors'
import { audit } from './audit'
import { createIn, patchIn } from './crud'
import { METHODS, normalizePath, type Method } from './path'

type Json = Record<string, any>
export type SpecEndpoint = { key: string; method: Method; path: string; label: string; request: string | null; response: string | null }

const obj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)

/** $ref lokal dibuka; contoh dibuang karena bisa memuat data customer (BR-08). */
function resolver(doc: Json) {
  let budget = 0
  const walk = (v: unknown, trail: string[]): unknown => {
    if (++budget > 20_000) return '(dipotong)'
    if (Array.isArray(v)) return v.map((x) => walk(x, trail))
    if (!obj(v)) return v
    if (typeof v.$ref === 'string') {
      const ref = v.$ref
      const name = ref.split('/').pop()
      if (!ref.startsWith('#/') || trail.includes(ref) || trail.length > 8) return `(${name})`
      const target = ref.slice(2).split('/').map((s) => decodeURIComponent(s).replace(/~1/g, '/').replace(/~0/g, '~'))
        .reduce<unknown>((o, k) => (obj(o) && Object.hasOwn(o, k) ? o[k] : undefined), doc)
      return target === undefined ? `(${name})` : walk(target, [...trail, ref])
    }
    // "example" bisa juga nama field di dalam properties; hanya buang yang berperan sebagai kata kunci skema.
    return Object.fromEntries(Object.entries(v)
      .filter(([k]) => !(k === 'example' || k === 'examples') || trail.at(-1) === '@properties')
      .map(([k, x]) => [k, walk(x, k === 'properties' ? [...trail, '@properties'] : trail.at(-1) === '@properties' ? trail.slice(0, -1) : trail)]))
  }
  return (v: unknown) => { budget = 0; return walk(v, []) }
}

export function parseSpec(text: string): SpecEndpoint[] {
  if (Buffer.byteLength(text) > 5 * 1024 * 1024) throw tooLarge()
  let doc: unknown
  try {
    doc = parse(text)
  } catch {
    throw badRequest('This file is not valid JSON or YAML.')
  }
  if (!obj(doc) || !(doc.openapi || doc.swagger) || !obj(doc.paths)) throw badRequest('This is not an OpenAPI or Swagger file with a list of paths.')
  const resolve = resolver(doc)
  const server = typeof doc.basePath === 'string' ? doc.basePath : typeof doc.servers?.[0]?.url === 'string' ? doc.servers[0].url.replace(/^https?:\/\/[^/]+/i, '') : ''
  const prefix = server.startsWith('/') ? server.replace(/\/+$/, '') : ''
  const show = (v: unknown) => (v === undefined || (obj(v) && !Object.keys(v).length) ? null : JSON.stringify(v, null, 2).slice(0, 200_000))

  const out = new Map<string, SpecEndpoint>()
  for (const [raw, item] of Object.entries(doc.paths)) {
    if (!obj(item)) continue
    for (const method of METHODS) {
      const op = item[method.toLowerCase()]
      if (!obj(op)) continue
      const path = `${prefix}${raw.startsWith('/') ? raw : `/${raw}`}`.slice(0, 500)
      const params = [...(item.parameters ?? []), ...(op.parameters ?? [])].map((p) => resolve(p)).filter(obj)
      const media = (c: unknown) => (obj(c) ? (Object.values(c)[0] as Json | undefined)?.schema : undefined)
      const body = resolve(op.requestBody)
      const ok = Object.entries((op.responses ?? {}) as Json).find(([c]) => /^2/.test(c))
      const res = ok && resolve(ok[1])
      const request: Json = {}
      const plain = params.filter((p) => p.in !== 'body')
      if (plain.length) request.parameters = plain.map((p) => ({ name: p.name, in: p.in, required: !!p.required, type: p.schema?.type ?? p.type }))
      const schema = obj(body) ? (media(body.content) ?? undefined) : params.find((p) => p.in === 'body')?.schema
      if (schema !== undefined) request.body = schema
      const key = `${method} ${normalizePath(path)}`
      if (!out.has(key)) out.set(key, {
        key, method, path, label: String(op.summary || op.operationId || `${method} ${path}`).trim().slice(0, 200),
        request: show(request), response: ok && obj(res) ? show({ status: ok[0], body: media(res.content) ?? res.schema ?? res.description }) : null,
      })
    }
  }
  if (!out.size) throw badRequest('This file has no APIs.')
  return [...out.values()]
}

export type ImportPreview = {
  added: SpecEndpoint[]
  changed: (SpecEndpoint & { id: number; version: number; fields: string[]; archived: boolean })[]
  missing: { id: number; key: string; label: string; method: string; path: string; flagged: boolean }[]
  same: number
}

export async function previewImport(serviceId: number, text: string): Promise<ImportPreview> {
  const spec = parseSpec(text)
  const rows = await db.endpoint.findMany({ where: { serviceId } })
  const mine = new Map(rows.map((e) => [`${e.method} ${e.pathKey}`, e]))
  const inFile = new Set(spec.map((s) => s.key))
  const changed: ImportPreview['changed'] = []
  let same = 0
  for (const s of spec) {
    const e = mine.get(s.key)
    if (!e) continue
    // Nama biasa ditulis orang; import tidak pernah menimpanya.
    const fields = [s.path !== e.path && 'path', s.request !== e.request && 'request', s.response !== e.response && 'response', e.missingInImport && 'back in the file', e.status === 'archived' && 'archived'].filter((x): x is string => !!x)
    if (fields.length) changed.push({ ...s, id: e.id, version: e.version, fields, archived: e.status === 'archived' })
    else same++
  }
  return {
    added: spec.filter((s) => !mine.has(s.key)), changed, same,
    missing: rows.filter((e) => e.status === 'active' && !inFile.has(`${e.method} ${e.pathKey}`)).map((e) => ({ id: e.id, key: `${e.method} ${e.pathKey}`, label: e.label, method: e.method, path: e.path, flagged: e.missingInImport })),
  }
}

export const importSchema = z.object({ serviceId: z.number().int().positive(), text: z.string().min(1) })
export const applySchema = importSchema.extend({ keys: z.array(z.string().max(600)).max(5000) })

export async function applyImport(user: CurrentUser, body: unknown) {
  assertCan(canEditShared(user))
  const { serviceId, text, keys } = applySchema.parse(body)
  if (!(await db.service.count({ where: { id: serviceId, status: 'active' } }))) throw badRequest('Service not found.')
  const plan = await previewImport(serviceId, text)
  const chosen = new Set(keys)
  const count = { added: 0, changed: 0, flagged: 0 }
  // ponytail: satu transaksi per API dan import bisa diulang dengan aman; satu transaksi besar akan mengunci terlalu lama.
  for (const s of plan.added) if (chosen.has(s.key)) {
    await inTx((tx) => createIn(tx, user, 'endpoints', { serviceId, label: s.label, method: s.method, path: s.path, request: s.request, response: s.response }))
    count.added++
  }
  for (const s of plan.changed) if (chosen.has(s.key)) {
    if (s.archived) throw conflict('ARCHIVED', `${s.method} ${s.path} is archived. Restore it first.`)
    await inTx(async (tx) => {
      await tx.endpoint.updateMany({ where: { id: s.id }, data: { missingInImport: false } })
      await patchIn(tx, user, 'endpoints', s.id, { version: s.version, path: s.path, request: s.request, response: s.response })
    })
    count.changed++
  }
  const gone = plan.missing.filter((m) => chosen.has(m.key) && !m.flagged)
  if (gone.length) await inTx(async (tx) => {
    // Hanya ditandai, tidak pernah dihapus (UAT-13).
    await tx.endpoint.updateMany({ where: { id: { in: gone.map((m) => m.id) } }, data: { missingInImport: true } })
    for (const m of gone) await audit(tx, user, { entity: 'endpoints', entityId: m.id, action: 'missing-in-import' })
    count.flagged = gone.length
  })
  return count
}

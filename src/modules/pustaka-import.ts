import { Prisma } from '@prisma/client'
import { z, ZodError } from 'zod'
import { assertCan, canEditApp, canEditShared, type CurrentUser } from '@/lib/access'
import { db, inTx } from '@/lib/db'
import { AppError, badRequest } from '@/lib/errors'
import { audit, markReaching } from './audit'
import { assertNoSecret, create, find, patch } from './crud'
import { byPrefix, cleanPath, type FileMarker, type FileStep, gatewayKey, isNextAuth, low, markerRef, parseCall, readFiles, routeKey, serviceKey } from './pustaka-file'
import { fieldsOf, type Kind, RULE, schemaFor, STEP_TYPES, traceSaveSchema } from './kinds'
import { normalizePath } from './path'
import { saveTraceSteps, traceSteps } from './trace-steps'

type Data = Record<string, any>
const GROUPS = ['Service', 'Table', 'Event', 'API', 'Event receiver', 'Role', 'Page', 'Flow'] as const
export type PustakaItem = {
  key: string; group: (typeof GROUPS)[number]; name: string; tech: string
  /** new: belum ada. fill: ada, bagian yang kosong dilengkapi. same: tidak ada yang perlu ditulis. skip: tidak bisa disimpan. */
  status: 'new' | 'fill' | 'same' | 'skip'; adds: string[]; notes: string[]
}
export type PustakaPreview = { app: { id: number; name: string } | null; warning: string | null; items: PustakaItem[]; bad: string[]; unknown: { about: string | null; reason: string | null; source: string | null }[] }

/** Awalan kode service penampung untuk API yang pemiliknya belum diketahui. */
const HOLD = 'belum-dipastikan-'
/** "/order/api/v2/x" berakhiran "/api/v2/x". Minimal dua bagian tetap, supaya "/:id" tidak cocok dengan apa saja. */
const endsWith = (long: string, short: string) => long !== short && long.endsWith(short) && short.split('/').filter((s) => s && s !== '{}').length >= 2

const inputSchema = z.object({ appId: z.number().int().positive().nullish(), texts: z.array(z.string().min(1)).min(1).max(20) })
export const previewPustaka = (user: CurrentUser, body: unknown) => { const i = inputSchema.parse(body); return walk(user, i.texts, i.appId ?? null, null) }
export async function applyPustaka(user: CurrentUser, body: unknown) {
  const i = inputSchema.extend({ keys: z.array(z.string().max(1200)).max(20_000) }).parse(body)
  const chosen = new Set(i.keys)
  const items = (await walk(user, i.texts, i.appId ?? null, chosen)).items.filter((x) => chosen.has(x.key))
  return { saved: items.filter((x) => x.status === 'new' || x.status === 'fill').length, items: items.filter((x) => x.status === 'skip' || x.notes.length) }
}

/**
 * Pratinjau dan penyimpanan memakai jalur yang sama: tanpa `chosen` tidak ada yang ditulis, data baru cukup diberi id sementara.
 * Isi yang sudah ada tidak pernah ditimpa, jadi berkas yang sama aman diimport berulang kali.
 * ponytail: satu transaksi per data dan seluruh kunci dimuat ke memori; pindahkan ke antrean bila berkasnya sampai ribuan API.
 */
async function walk(user: CurrentUser, texts: string[], wantedApp: number | null, chosen: Set<string> | null): Promise<PustakaPreview> {
  assertCan(canEditShared(user))
  const file = readFiles(texts)
  const ofApp = file.screens.length + file.flows.length + file.roles.length > 0
  const codes = [...new Set(file.apps.map((a) => low(a.code)))]
  if (codes.length > 1) throw badRequest(`These files are from several apps (${codes.join(', ')}). Import one app at a time.`)
  const app = !ofApp ? null : wantedApp ? await db.app.findFirst({ where: { id: wantedApp, status: 'active' } }) : codes[0] ? await db.app.findFirst({ where: { code: codes[0], status: 'active' } }) : null
  if (ofApp && !app) throw badRequest(`This file has pages or flows${codes[0] && !wantedApp ? ` for “${codes[0]}”, an app that does not exist yet` : ''}. Click Add page, pick the app, then import it there.`)
  if (app) assertCan(canEditApp(user, app.id), 'You are not an editor of this app.')

  // Frontend jarang tahu nama service-nya. API-nya tetap dicatat di service penampung, lalu pindah begitu berkas pemiliknya diimport.
  const holder = app && `${HOLD}${low(app.code)}`.slice(0, 100)
  const front = app && `frontend-${low(app.code)}`.slice(0, 100)
  const homeless = file.endpoints.filter((e) => !e.service)
  if (homeless.length && !holder) file.bad.push(`${homeless.length} APIs have no service. Click Add page, pick the app, then import there to keep them.`)
  const own = <T extends { service: string | null }>(list: T[], path: (x: T) => string) => list.flatMap((x) => {
    const p = path(x), service = front && isNextAuth(p) && (!x.service || serviceKey(x.service) === serviceKey(p.split('/')[1])) ? front : x.service ?? holder
    return service ? [{ ...x, service }] : []
  })
  const fileEndpoints = own(file.endpoints, (e) => cleanPath(e.path)).map((e) => ({ ...e, path: cleanPath(e.path).startsWith('/') ? cleanPath(e.path) : `/${cleanPath(e.path)}` }))
    .sort((a, b) => Number(a.service === holder) - Number(b.service === holder))

  // ---- yang sudah ada
  type Ref = { id: number; status: string }
  const alive = (r: Ref) => r.status === 'active'
  const [sv, ep, tb, ev, co, ro, sc, fl] = await Promise.all([
    db.service.findMany({ select: { id: true, status: true, code: true, label: true, ownerTeam: true } }),
    db.endpoint.findMany({ select: { id: true, status: true, serviceId: true, method: true, pathKey: true, gatewayKey: true } }),
    db.dbTable.findMany({ select: { id: true, status: true, serviceId: true, name: true, columns: { select: { id: true, status: true, name: true } } } }),
    db.event.findMany({ select: { id: true, status: true, name: true } }),
    db.eventConsumer.findMany({ select: { id: true, status: true, eventId: true, serviceId: true, subscription: true } }),
    app ? db.appRole.findMany({ where: { appId: app.id }, select: { id: true, status: true, name: true } }) : [],
    app ? db.screen.findMany({ where: { appId: app.id }, select: { id: true, status: true, route: true } }) : [],
    app ? db.flow.findMany({ where: { appId: app.id }, select: { id: true, status: true, name: true } }) : [],
  ])
  const services = new Map<string, Ref>(sv.map((s) => [low(s.code), s]))
  const events = new Map<string, Ref>(ev.map((e) => [low(e.name), e]))
  const consumers = new Map<string, Ref>(co.map((c) => [low(`${c.eventId} ${c.serviceId} ${c.subscription}`), c]))
  const roles = new Map<string, Ref>(ro.map((r) => [low(r.name), r]))
  const screens = new Map<string, Ref>(sc.map((s) => [routeKey(s.route), s]))
  // Nama flow boleh kembar di database; yang masih aktif didahulukan.
  const flows = new Map<string, Ref>([...fl].sort((a, b) => Number(alive(a)) - Number(alive(b))).map((f) => [low(f.name), f]))
  const endpoints: (Ref & { serviceId: number; method: string; pathKey: string; gatewayKey: string | null })[] = ep.map((e) => ({ ...e, gatewayKey: e.gatewayKey && gatewayKey(e.gatewayKey) }))
  const tables: (Ref & { serviceId: number; name: string; columns: (Ref & { name: string })[] })[] = tb
  const codeOf = new Map(sv.map((s) => [s.id, s.code]))
  const guessedSvc = new Set(sv.filter((s) => s.label === s.code && !s.ownerTeam).map((s) => s.id))

  // ---- pencatatan
  const items = new Map<string, PustakaItem>()
  const item = (group: PustakaItem['group'], id: string, name: string, tech: string): PustakaItem => {
    const key = `${group}:${low(id)}`
    if (!items.has(key)) items.set(key, { key, group, name, tech, status: 'same', adds: [], notes: [] })
    return items.get(key)!
  }
  let fake = 1_000_000_000
  const isFake = (id: number) => id > 1_000_000_000
  const attempt = async (it: PustakaItem, fn: () => Promise<void>, partial = false) => {
    if ((chosen && !chosen.has(it.key)) || it.status === 'skip') return
    try { await fn() } catch (e) {
      const text = e instanceof AppError ? e.message : e instanceof ZodError ? `${e.issues[0].path.join('.')}: ${e.issues[0].message}` : e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' ? 'This already exists.' : null
      if (!text) throw e
      it.notes.push(text)
      if (!partial) it.status = 'skip'
    }
  }
  const adding = (it: PustakaItem, what: string[]) => { it.adds.push(...what); if (it.status === 'same') it.status = 'fill' }
  const insert = async (kind: Kind, body: Data) => {
    if (chosen) return (await create(user, kind, body)).id
    schemaFor(kind, 'create').parse(body)
    assertNoSecret(body.request, body.response, body.payload)
    return ++fake
  }
  const update = async (kind: Kind, row: Data, change: Data) => { assertNoSecret(change.request, change.response, change.payload); if (chosen) await patch(user, kind, row.id, { version: row.version, ...change }) }
  /** Buat bila belum ada, lengkapi bila ada yang kosong. `auto` adalah nama sementara buatan import, boleh diganti. */
  const put = async (it: PustakaItem, kind: Kind, old: Ref | undefined, body: Data, auto?: string): Promise<number> => {
    if (!old) { it.status = 'new'; return insert(kind, body) }
    if (!alive(old)) throw badRequest('It is archived. An admin can restore it in Users & archive.')
    if (isFake(old.id)) return old.id
    const row = await find(db, kind, old.id)
    const names = fieldsOf(kind).filter((f) => !f.required && !f.fixed && body[f.name] != null && row[f.name] == null).map((f) => f.name)
    if (auto && row.label === auto && body.label !== auto) names.push('label')
    if (!names.length) return old.id
    adding(it, names.map((n) => fieldsOf(kind).find((f) => f.name === n)!.label.toLowerCase()))
    await update(kind, row, Object.fromEntries(names.map((n) => [n, body[n]])))
    return old.id
  }

  // ---- mencari rujukan
  const single = <T>(list: T[]) => (list.length === 1 ? list[0] : undefined)
  const svcOf = (code: string) => services.get(low(code)) ?? single([...new Set([...services].filter(([k]) => serviceKey(k) === serviceKey(code)).map(([, s]) => s))])
  const svcId = (code: string) => {
    const s = svcOf(code)
    if (!s || !alive(s)) throw badRequest(`Service ${code} ${s ? 'is archived' : 'does not exist yet'}.`)
    return s.id
  }
  const held = (e: { serviceId: number }) => !!codeOf.get(e.serviceId)?.startsWith(HOLD)
  const findEndpoint = (service: string | null, call: { method: string; key: string }): (typeof endpoints)[number] | undefined => {
    if (front && isNextAuth(call.key) && (!service || service === front || serviceKey(service) === serviceKey(call.key.split('/')[1]))) service = front
    if (service?.startsWith(HOLD)) service = null
    const all = endpoints.filter((e) => e.method === call.method && alive(e)), own = service ? all.filter((e) => e.serviceId === svcOf(service!)?.id) : []
    const via = gatewayKey(call.key), pre = byPrefix(call.key), home = pre && svcOf(pre.service)
    return own.find((e) => e.pathKey === call.key) ?? single(own.filter((e) => e.gatewayKey === via)) ?? single(all.filter((e) => e.gatewayKey === via))
      ?? (home && (!service || home.id === svcOf(service)?.id) ? all.find((e) => e.serviceId === home.id && e.pathKey === normalizePath(pre.path)) : undefined) ?? (service ? undefined : single(all.filter((e) => e.pathKey === call.key)) ?? single(all.filter((e) => !held(e) && endsWith(call.key, e.pathKey))))
  }
  const findTable = (name: string, serviceId?: number) => {
    const all = tables.filter((t) => low(t.name) === low(name) && alive(t))
    return all.find((t) => t.serviceId === serviceId) ?? single(all)
  }

  // ---- yang disebut tapi tidak dijelaskan ikut didaftarkan, supaya rujukannya tidak putus
  const owners = [...fileEndpoints, ...file.consumers].map((o) => ({ service: o.service, steps: o.steps, who: 'path' in o ? `${o.method} ${o.path}` : `penerima ${o.event}` }))
  const calls = [...owners.flatMap((o) => o.steps.flatMap((s) => (s.type === 'call' && s.endpoint ? [{ ...s.endpoint, who: o.who }] : []))), ...file.screens.flatMap((s) => s.markers.flatMap((m) => m.usages.map((u) => ({ ...u, who: `${s.name} › ${m.label}` }))))]
    .flatMap((c) => { const call = parseCall(c.endpoint); return call ? own([{ service: c.service, call, who: c.who }], (x) => x.call.path) : [] })

  const svc = new Map<string, { code: string; label: string | null; ownerTeam: string | null }>(file.services.map((s) => [low(s.code), s]))
  for (const code of [...file.tables, ...file.events, ...fileEndpoints, ...file.consumers, ...calls].map((x) => x.service)) if (code !== holder && !svcOf(code) && ![...svc.keys()].some((k) => serviceKey(k) === serviceKey(code))) svc.set(low(code), { code, label: code === front ? `Frontend ${app!.name}`.slice(0, 200) : null, ownerTeam: null })
  const putService = async (s: { code: string; label: string | null; ownerTeam: string | null }) => {
    const it = item('Service', s.code, s.label ?? s.code, s.code)
    await attempt(it, async () => { services.set(low(s.code), { id: await put(it, 'services', svcOf(s.code), { code: s.code, label: s.label ?? s.code, ownerTeam: s.ownerTeam }, codeOf.get(svcOf(s.code)?.id ?? 0) ?? s.code), status: 'active' }); const { id } = services.get(low(s.code))!; if (!codeOf.has(id)) codeOf.set(id, s.code) })
  }
  for (const s of svc.values()) await putService(s)

  type WantTable = { service: string; name: string; label: string | null; columns: Map<string, string | null> }
  const want = new Map<string, WantTable>()
  const tkey = (service: string, name: string) => low(`${service}.${name}`)
  const addCols = (t: WantTable, cols: { name: string; label: string | null }[]) => { for (const c of cols) if (!t.columns.get(low(c.name))) t.columns.set(low(c.name), c.label ?? null) }
  const colName = new Map<string, string>()
  const seen = (name: string) => { if (!colName.has(low(name))) colName.set(low(name), name); return name }
  for (const t of file.tables) {
    const w = want.get(tkey(t.service, t.name)) ?? { service: t.service, name: t.name, label: t.label, columns: new Map() }
    t.columns.forEach((c) => seen(c.name))
    addCols(w, t.columns); want.set(tkey(t.service, t.name), w)
  }
  const wantTable = (name: string, service: string | null): WantTable | undefined => {
    const own = service && want.get(tkey(service, name)), known = findTable(name, service ? svcOf(service)?.id : undefined)
    const hit = own || (known && want.get(tkey(codeOf.get(known.serviceId) ?? '', name))) || (!known && single([...want.values()].filter((t) => low(t.name) === low(name)))) || undefined
    if (hit) return hit
    const home = known ? codeOf.get(known.serviceId) : service
    if (!home) return
    const w: WantTable = { service: home, name, label: null, columns: new Map() }
    want.set(tkey(home, name), w)
    return w
  }
  for (const o of owners) for (const s of o.steps) if ((s.type === 'read' || s.type === 'write') && s.table) { const t = wantTable(s.table, o.service); if (t) addCols(t, s.columns.map((name) => ({ name: seen(name), label: null }))) }
  const columnRef = (raw: string | null | undefined) => { const p = raw?.split('.'); return p && p.length >= 2 ? { table: p.at(-2)!, column: p.at(-1)! } : null }
  for (const m of file.screens.flatMap((s) => s.markers)) { const c = columnRef(m.field?.column), t = c && wantTable(c.table, null); if (t) addCols(t, [{ name: seen(c.column), label: null }]) }
  for (const t of want.values()) {
    const it = item('Table', `${t.service}.${t.name}`, t.label ?? t.name, `${t.service} · ${t.name}`)
    await attempt(it, async () => {
      const serviceId = svcId(t.service), old = tables.find((x) => x.serviceId === serviceId && low(x.name) === low(t.name))
      const id = await put(it, 'tables', old, { serviceId, name: t.name, label: t.label ?? t.name }, t.name)
      const row = old ?? { id, status: 'active', serviceId, name: t.name, columns: [] }
      if (!old) tables.push(row)
      const fresh = [...t.columns].filter(([k]) => !row.columns.some((c) => low(c.name) === k))
      for (const [k, label] of fresh) row.columns.push({ id: await insert('columns', { tableId: id, name: colName.get(k)!, label: label ?? colName.get(k)! }), status: 'active', name: k })
      if (fresh.length) adding(it, [`columns ${fresh.map(([k]) => colName.get(k)).join(', ')}`])
    })
  }

  type WantEvent = (typeof file.events)[number]
  const wantEvents = new Map<string, WantEvent>(file.events.map((e) => [low(e.name), e]))
  for (const o of owners) for (const s of o.steps) if (s.type === 'publish' && s.event && !wantEvents.has(low(s.event)) && !events.has(low(s.event))) wantEvents.set(low(s.event), { service: o.service, name: s.event, label: null, topic: null, payload: null })
  for (const e of wantEvents.values()) {
    const it = item('Event', e.name, e.label ?? e.name, e.name)
    await attempt(it, async () => { events.set(low(e.name), { id: await put(it, 'events', events.get(low(e.name)), { producerServiceId: svcId(e.service), name: e.name, label: e.label ?? e.name, topic: e.topic, payload: e.payload }, e.name), status: 'active' }) })
  }

  const ekey = (service: string, method: string, path: string) => `${service} ${method} ${normalizePath(path)}`
  /** API yang tadinya hanya dikenal dari frontend; di sana path-nya bisa berawalan gateway. */
  const adopt = (method: string, key: string, gateway: string | null) => {
    const all = endpoints.filter((x) => x.method === method && alive(x)), list = all.filter(held)
    // Service hasil tebakan prefix bisa ternyata bagian dari service lain; alamat gateway yang sama membuktikannya.
    const guessed = single(all.filter((x) => guessedSvc.has(x.serviceId) && !!x.gatewayKey && (x.gatewayKey === key || (!!gateway && x.gatewayKey === gatewayKey(gateway)))))
    if (guessed) return guessed
    return single(list.filter((x) => x.pathKey === gateway)) ?? single(list.filter((x) => x.pathKey === key)) ?? single(list.filter((x) => endsWith(x.pathKey, key)))
  }
  const putEndpoint = async (e: { service: string; method: string; path: string; label: string | null } & Data) => {
    const stray0 = e.service === holder, call = { method: e.method, key: normalizePath(e.path) }
    const known = stray0 ? findEndpoint(null, call) : undefined
    const pre = !known && (stray0 || (e.fromCall && svcOf(byPrefix(e.path)?.service ?? '')?.id === svcOf(e.service)?.id)) ? byPrefix(e.path) : null
    if (pre) {
      if (stray0 && !svcOf(pre.service)) await putService({ code: pre.service, label: null, ownerTeam: null })
      const at = svcOf(pre.service)
      e = { ...e, service: (at && codeOf.get(at.id)) ?? pre.service, path: pre.path, gatewayPath: pre.gateway }
    }
    const auto = `${e.method} ${e.path}`.slice(0, 200), stray = e.service === holder
    // Yang dicatat frontend bisa jadi sudah dikenal dari berkas backend.
    if (stray && !known && !services.has(holder!)) await putService({ code: holder!, label: `${app!.name} APIs, service not confirmed`.slice(0, 200), ownerTeam: null })
    let rowId = 0
    const it = item('API', ekey(e.service, e.method, e.path), e.label ?? auto, `${e.service} · ${e.method} ${e.path}`)
    await attempt(it, async () => {
      const serviceId = known?.serviceId ?? svcId(e.service), pathKey = normalizePath(e.path)
      let old = known ?? endpoints.find((x) => x.serviceId === serviceId && x.method === e.method && x.pathKey === pathKey)
      const waiting = old || e.service.startsWith(HOLD) ? undefined : adopt(e.method, pathKey, e.gatewayPath && normalizePath(e.gatewayPath))
      if (waiting) {
        adding(it, ['moved from “service not confirmed”, page links included'])
        const via = waiting.gatewayKey ?? (waiting.pathKey === pathKey ? null : waiting.pathKey)
        if (chosen && !isFake(waiting.id)) await inTx(async (tx) => {
          const row = await tx.endpoint.findUniqueOrThrow({ where: { id: waiting.id } })
          await tx.endpoint.update({ where: { id: row.id }, data: { serviceId, path: e.path, pathKey, version: { increment: 1 }, ...(row.label === `${row.method} ${row.path}`.slice(0, 200) && { label: auto }), ...(via && !row.gatewayPath && { gatewayPath: row.path, gatewayKey: row.pathKey }) } })
          await audit(tx, user, { entity: 'endpoints', entityId: row.id, action: 'update', before: { serviceId: row.serviceId, path: row.path }, after: { serviceId, path: e.path } })
          await markReaching(tx, [`E${row.id}`], ['BE'])
        })
        Object.assign(waiting, { serviceId, pathKey, gatewayKey: via ?? waiting.gatewayKey })
        old = waiting
      }
      const id = await put(it, 'endpoints', old, { serviceId, method: e.method, path: e.path, label: e.label ?? auto, gatewayPath: e.gatewayPath ?? null, request: e.request ?? null, response: e.response ?? null }, old && !isFake(old.id) ? await db.endpoint.findUnique({ where: { id: old.id }, select: { method: true, path: true } }).then((x) => `${x!.method} ${x!.path}`.slice(0, 200)) : auto)
      if (!old) endpoints.push({ id, status: 'active', serviceId, method: e.method, pathKey, gatewayKey: e.gatewayPath ? normalizePath(e.gatewayPath) : null })
      if (e.errors?.length) {
        const row = isFake(id) ? null : await find(db, 'endpoints', id)
        if (!row?.errors.length) { adding(it, [`${e.errors.length} errors`]); if (row) await update('endpoints', row, { errors: e.errors }) }
      }
      rowId = id
    })
    return { it, id: rowId }
  }
  const placed = new Map<(typeof fileEndpoints)[number], { it: PustakaItem; id: number }>()
  for (const e of fileEndpoints) placed.set(e, await putEndpoint(e))
  for (const c of calls) if (!findEndpoint(c.service, c.call)) {
    const { it } = await putEndpoint({ service: c.service, method: c.call.method, path: c.call.path, label: null, fromCall: true })
    if (!chosen && !it.notes.length && c.service !== holder) it.notes.push(`Mentioned in ${c.who} without details. Importing from the ${c.service} code will fill them in.`)
  }

  const putTrace = async (it: PustakaItem, owner: { kind: 'endpoints' | 'event-consumers'; id: number }, steps: FileStep[], serviceId: number) => {
    if (!steps.length || (!isFake(owner.id) && (await traceSteps(db, owner)).length)) return
    const rows = steps.map((s, i) => {
      const call = s.type === 'call' ? parseCall(s.endpoint?.endpoint) : null
      const to = s.type === 'call' ? call && findEndpoint(s.endpoint!.service, call) : s.type === 'publish' ? s.event && events.get(low(s.event)) : s.type === 'read' || s.type === 'write' ? s.table && findTable(s.table, serviceId) : true
      const aim = s.table ?? s.event ?? s.endpoint?.endpoint
      const description = s.description ?? `${STEP_TYPES[s.type]}${aim ? ` ${aim}` : ''}`
      const base = { type: s.type, description, onFailure: s.onFailure, isAsync: s.isAsync, columnIds: [] as number[] }
      if (!to) { it.notes.push(`Step ${i + 1}: the target ${aim ? `(${aim}) was not found` : 'is missing'}, so it was saved as External system.`); return { ...base, type: 'external' as const } }
      if (to === true) return base
      if (s.type === 'call') return { ...base, targetEndpointId: to.id }
      if (s.type === 'publish') return { ...base, targetEventId: to.id }
      const t = to as (typeof tables)[number]
      return { ...base, targetTableId: t.id, columnIds: s.columns.flatMap((c) => t.columns.filter((x) => alive(x) && low(x.name) === low(c)).map((x) => x.id)) }
    })
    const bad = rows.findIndex((r) => r.type === 'rule' && !RULE.test(r.description))
    if (bad >= 0) throw badRequest(`Steps not saved: the rule in step ${bad + 1} must look like “If …, then …”. Fix the file, then import it again.`)
    traceSaveSchema.parse({ version: 1, steps: rows })
    adding(it, [`${rows.length} steps`])
    if (chosen) { const { version } = await find(db, owner.kind, owner.id); await saveTraceSteps(user, owner, { version, steps: rows }) }
  }
  for (const [e, { it, id }] of placed) {
    const row = endpoints.find((x) => x.id === id)
    if (row && e.steps.length) await attempt(it, () => putTrace(it, { kind: 'endpoints', id }, e.steps, row.serviceId), true)
  }
  for (const c of file.consumers) {
    const subscription = c.subscription ?? 'Unknown'
    const it = item('Event receiver', `${c.event} ${c.service} ${subscription}`, `${c.service} receives ${c.event}`, subscription)
    let id = 0
    await attempt(it, async () => {
      const event = events.get(low(c.event)), serviceId = svcId(c.service)
      if (!event || !alive(event)) throw badRequest(`Event ${c.event} does not exist yet. Also import the file from the service that sends it.`)
      const key = low(`${event.id} ${serviceId} ${subscription}`)
      id = await put(it, 'event-consumers', consumers.get(key), { eventId: event.id, serviceId, subscription })
      consumers.set(key, { id, status: 'active' })
    })
    if (id) await attempt(it, () => putTrace(it, { kind: 'event-consumers', id }, c.steps, svcId(c.service)), true)
  }

  if (app) {
    const importedMarkerIds = new Map<string, number>()
    const refKey = (route: string, ref: string) => `${routeKey(route)}|${ref}`
    const names = new Map([...file.roles, ...file.screens.flatMap((s) => s.markers.flatMap((m) => m.roles)), ...file.flows.flatMap((f) => f.roles)].map((r) => [low(r.name), r.name]))
    for (const [k, name] of names) {
      const it = item('Role', name, name, '')
      await attempt(it, async () => { roles.set(k, { id: await put(it, 'app-roles', roles.get(k), { appId: app.id, name }), status: 'active' }) })
    }
    const access = (list: { name: string; access: 'yes' | 'no' }[]) => { const m = new Map<number, 'yes' | 'no'>(); for (const r of list) { const x = roles.get(low(r.name)); if (x && alive(x)) m.set(x.id, r.access) } return [...m].map(([appRoleId, access]) => ({ appRoleId, access })) }

    for (const s of file.screens) {
      const it = item('Page', routeKey(s.route), s.name, s.route)
      await attempt(it, async () => {
        const old = screens.get(routeKey(s.route)), screenId = await put(it, 'screens', old, { appId: app.id, name: s.name, route: s.route })
        screens.set(routeKey(s.route), { id: screenId, status: 'active' })
        const rows = isFake(screenId) ? [] : await db.marker.findMany({ where: { screenId }, include: { field: true, usages: { orderBy: { seq: 'asc' } }, roles: true }, orderBy: { id: 'asc' } })
        const pairs = pair(s.markers, rows)
        let added = 0, filled = 0, linked = 0
        for (const m of s.markers) {
          const usages = m.usages.flatMap((u) => {
            const call = parseCall(u.endpoint), e = call && findEndpoint(u.service, call)
            if (!e) it.notes.push(`${m.label}: API ${u.endpoint ?? 'without an address'} ${!call ? 'could not be read' : 'does not exist yet'}, so it was not linked.`)
            return e ? [{ endpointId: e.id, triggerType: u.trigger }] : []
          }).filter((u, i, a) => a.findIndex((x) => x.endpointId === u.endpointId && x.triggerType === u.triggerType) === i)
          const c = m.kind === 'field' ? columnRef(m.field?.column) : null, col = c && findTable(c.table)?.columns.find((x) => alive(x) && low(x.name) === low(c.column))
          if (c && !col) it.notes.push(`${m.label}: column ${m.field!.column} does not exist yet, or is in several services.`)
          const field = m.kind === 'field' && m.field ? { validationText: m.field.validation, requestName: m.field.requestName, columnId: col?.id ?? null } : null
          const body: Data = {
            label: m.label, kind: m.kind, shape: 'area', testId: m.testId, matchText: m.match?.text ?? null, matchName: m.match?.name ?? null, usages, field, roles: access(m.roles),
            description: [m.description, m.visibleWhen && `Appears after ${m.visibleWhen.replace(/\.$/, '')}.`].filter(Boolean).join(' ') || null,
          }
          const row = pairs.get(m)
          await attempt(it, async () => {
            if (!row) { const id = await insert('markers', { ...body, screenId }); importedMarkerIds.set(refKey(s.route,markerRef(m)),id); added++; linked += usages.length; return }
            if (row.status === 'archived') return // sengaja diarsipkan orang; jangan dihidupkan lagi
            importedMarkerIds.set(refKey(s.route,markerRef(m)),row.id)
            const change: Data = {}
            for (const k of ['description', 'testId', 'matchText', 'matchName'] as const) if (row[k] == null && body[k] != null) change[k] = body[k]
            const more = usages.filter((u) => !row.usages.some((x) => x.endpointId === u.endpointId && x.triggerType === u.triggerType))
            linked += more.length
            if (more.length) change.usages = [...row.usages.map((u) => ({ endpointId: u.endpointId, triggerType: u.triggerType })), ...more]
            const extra = (body.roles as { appRoleId: number }[]).filter((r) => !row.roles.some((x) => x.appRoleId === r.appRoleId))
            if (extra.length) change.roles = [...row.roles.map((r) => ({ appRoleId: r.appRoleId, access: r.access })), ...extra]
            const f = row.field
            if (field && row.kind === 'field' && ((['validationText', 'requestName', 'columnId'] as const).some((k) => f?.[k] == null && field[k] != null))) change.field = { validationText: f?.validationText ?? field.validationText, requestName: f?.requestName ?? field.requestName, columnId: f?.columnId ?? field.columnId }
            if (Object.keys(change).length) { filled++; await update('markers', row, change) }
          }, true)
        }
        const says = [added && `${added} new markers`, filled && `${filled} markers updated`, linked && `${linked} API links`].filter((x): x is string => !!x)
        if (says.length) adding(it, says)
      })
    }

    for (const f of file.flows) {
      const it = item('Flow', f.name, f.name, '')
      await attempt(it, async () => {
        const old = flows.get(low(f.name)), row = old && alive(old) ? await find(db, 'flows', old.id) : null
        const build = async () => ({
          steps: await Promise.all(f.steps.map(async (s) => {
            const x = screens.get(routeKey(s.screen)); if (!x || !alive(x)) throw badRequest(`Page ${s.screen} ${x ? 'is archived' : 'does not exist yet'}.`)
            const markerIds: number[] = []
            for (const ref of s.markerRefs) {
              let id = importedMarkerIds.get(refKey(s.screen,ref))
              if (!id && !isFake(x.id)) {
                const wants = file.screens.find(p=>routeKey(p.route)===routeKey(s.screen))?.markers.filter(m=>markerRef(m)===ref) ?? []
                const rows = await db.marker.findMany({where:{screenId:x.id,status:'active'},orderBy:{id:'asc'}})
                if (wants.length===1) id=pair(wants,rows).get(wants[0])?.id
              }
              if (!id) throw badRequest(`Marker ${ref} on ${s.screen} was not saved; select its page too.`)
              markerIds.push(id)
            }
            return { key:s.key, screenId:x.id, label:s.label, markerIds }
          })),
          branches: f.branches.map((b) => { for (const k of [b.from, b.to]) if (k && !f.steps.some((s) => s.key === k)) throw badRequest(`What-if “${b.condition}” points to a missing step “${k}”.`); return { from: b.from, to: b.to, conditionText: b.condition, resultText: b.result } }),
        })
        const basic = { appId: app.id, name: f.name, goal: f.goal, startCondition: f.startCondition, endCondition: f.endCondition }
        if (!old) { const parts = await build(); it.status = 'new'; it.adds.push(`${f.steps.length} steps`); await insert('flows', { ...basic, roles: access(f.roles), ...parts }); return }
        if (row && !row.steps.length && f.steps.length) { const parts = await build(); adding(it, [`${f.steps.length} steps`]); await update('flows', row, parts) }
        await put(it, 'flows', old, basic)
      })
    }
  }

  const code = codes[0], tagged = file.screens.reduce((n, s) => n + s.markers.length, 0)
  const warnings = [
    app && code && code !== low(app.code) && `This file is for “${code}”, but you picked ${app.name} (${app.code}). Is that right?`,
    tagged > 0 && !file.screens.some((s) => s.markers.some((m) => m.usages.length)) && `This file has ${tagged} buttons and fields but no APIs. Confirm API relationships in the recorder or link APIs manually after import.`,
  ].filter((x) => !!x)
  return {
    app: app && { id: app.id, name: app.name }, bad: file.bad, unknown: file.unknown.slice(0, 500),
    warning: warnings.join(' ') || null,
    items: [...items.values()].sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group)),
  }
}

/** Cocokkan isi berkas dengan tanda yang sudah ada. Yang paling pasti lebih dulu, dan satu tanda hanya untuk satu pasangan. */
function pair<R extends { id: number; label: string; kind: string; testId: string | null; matchText: string | null; matchName: string | null }>(wants: FileMarker[], rows: R[]) {
  const out = new Map<FileMarker, R>(), taken = new Set<number>()
  const same = (a: string | null | undefined, b: string | null) => !!a && !!b && low(a) === low(b)
  for (const is of [
    (m: FileMarker, r: R) => !!m.testId && m.testId === r.testId,
    (m: FileMarker, r: R) => same(m.label, r.label) && m.kind === r.kind,
    (m: FileMarker, r: R) => m.kind === r.kind && same(m.match?.name, r.matchName),
    // Label bisa sudah dirapikan orang; tulisannya di layar tetap sama.
    (m: FileMarker, r: R) => m.kind === r.kind && same(m.match?.text, r.matchText),
  ]) for (const m of wants) {
    if (out.has(m)) continue
    const r = rows.find((x) => !taken.has(x.id) && is(m, x))
    if (r) { out.set(m, r); taken.add(r.id) }
  }
  return out
}

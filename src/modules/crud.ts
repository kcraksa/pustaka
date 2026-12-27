import { assertCan, canEditApp, canEditShared, type CurrentUser } from '@/lib/access'
import { db, inTx, type Tx } from '@/lib/db'
import { badRequest, conflict, notFound, staleVersion } from '@/lib/errors'
import { audit, markReaching, markScreen, markStale } from './audit'
import { loadGraph, type NodeKey } from './graph'
import { KINDS, schemaFor, type Kind } from './kinds'
import { normalizePath } from './path'
import { usagesOf } from './usages'

type Row = Record<string, any> & { id: number; version: number; status: 'active' | 'archived' }
type Data = Record<string, any>

// Nama model datang dari KINDS, bukan dari pengguna; Prisma tidak bisa mengetik akses dinamis ini.
const table = (tx: Tx, kind: Kind) => (tx as any)[KINDS[kind].model]

const INCLUDE: Partial<Record<Kind, object>> = {
  modules: { app: true },
  'app-roles': { app: true },
  screens: { app: true },
  flows: { app: true, roles: true, steps: { include: { markers: { orderBy: { seq: 'asc' } }, branches: true }, orderBy: { seq: 'asc' } } },
  markers: { screen: true, field: true, roles: true, usages: { orderBy: { seq: 'asc' } }, positions: true },
  endpoints: { service: true, errors: { orderBy: { httpStatus: 'asc' } } },
  tables: { service: true },
  columns: { table: { include: { service: true } } },
  events: { producer: true },
  'event-consumers': { event: true, service: true },
}

export async function find(tx: Tx, kind: Kind, id: number): Promise<Row> {
  const row = await table(tx, kind).findUnique({ where: { id }, include: INCLUDE[kind] })
  if (!row) throw notFound()
  return row
}

/** Isi pokok untuk riwayat: tanpa salinan data induk. */
function snapshot(row: Row) {
  const { app, service, table: t, event, producer, screen, updatedAt, ...rest } = row
  return rest
}

export const appIdOf = (kind: Kind, row: Data): number | null => (kind === 'apps' ? row.id : kind === 'markers' ? row.screen.appId : (row.appId ?? null))

function assertWrite(user: CurrentUser, kind: Kind, appId: number | null) {
  const scope = KINDS[kind].scope
  if (scope === 'admin') assertCan(user.isAdmin, 'Only admins can change apps.')
  else if (scope === 'shared') assertCan(canEditShared(user))
  else assertCan(appId !== null && canEditApp(user, appId), 'You are not an editor of this app.')
}

export function labelOf(kind: Kind, r: Data): string {
  switch (kind) {
    case 'endpoints': return `${r.label} · ${r.method} ${r.path}${r.service ? ` · ${r.service.code}` : ''}`
    case 'services': return `${r.label} · ${r.code}`
    case 'tables': return `${r.label} · ${r.name}${r.service ? ` · ${r.service.code}` : ''}`
    case 'columns': return `${r.label} · ${r.table ? `${r.table.name}.` : ''}${r.name}`
    case 'events': return `${r.label} · ${r.name}`
    case 'event-consumers': return `${r.service?.code} · ${r.subscription}`
    case 'screens': return `${r.name} · ${r.route}${r.app ? ` · ${r.app.name}` : ''}`
    case 'markers': return r.screen ? `${r.screen.name} › ${r.label}` : r.label
    default: return r.name
  }
}

/** Daftar dipakai kolom pilihan; isi bertingkatnya tidak perlu ikut. */
const LIST_INCLUDE: Partial<Record<Kind, object>> = { flows: { app: true }, markers: { screen: true }, endpoints: { service: true } }
const FILTERS = ['appId', 'serviceId', 'tableId', 'eventId', 'screenId'] as const

export async function list(kind: Kind, q: URLSearchParams) {
  const model = KINDS[kind]
  const where: Data = { status: q.get('status') === 'archived' ? 'archived' : 'active' }
  const own = new Set<string>([...model.fields.map((f) => f.name), ...(kind === 'markers' ? ['screenId'] : [])])
  for (const f of FILTERS) if (own.has(f) && Number(q.get(f))) where[f] = Number(q.get(f))
  const rows: Row[] = await table(db, kind).findMany({ where, include: LIST_INCLUDE[kind] ?? INCLUDE[kind], ...(kind === 'endpoints' && { omit: { request: true, response: true } }), orderBy: { id: 'asc' } })
  return rows.map((r) => ({ ...r, display: labelOf(kind, r), archivedReason: r.archivedReason as string | null }))
}

const existsActive = async (tx: Tx, kind: Kind, id: unknown, extra: Data = {}) => {
  if (id == null) return
  const n = await table(tx, kind).count({ where: { id, status: 'active', ...extra } })
  if (!n) throw badRequest(`The chosen ${KINDS[kind].label} does not exist, is archived, or belongs to another app.`)
}
const allActive = async (tx: Tx, kind: Kind, ids: number[], extra: Data = {}) => {
  const set = [...new Set(ids)]
  if (set.length && (await table(tx, kind).count({ where: { id: { in: set }, status: 'active', ...extra } })) !== set.length)
    throw badRequest(`The chosen ${KINDS[kind].label} does not exist, is archived, or does not match.`)
}

// Jenis datanya saja, misalnya "password": "string", boleh dicatat.
const SECRET = /eyJ[\w-]{10,}\.[\w-]{10,}\.|bearer\s+[\w.~+/-]{20,}|"(?:password|passwd|secret|access_?token)"\s*:\s*"(?!(?:string|number|null)")[^"]+"/i
export function assertNoSecret(...texts: unknown[]) {
  if (texts.some((t) => typeof t === 'string' && SECRET.test(t))) throw badRequest('This looks like it has a token or password. Remove it, then save again.')
}

/** Pisahkan kolom milik tabel utama dari isian bertingkat. */
function split(kind: Kind, input: Data) {
  const nestedKeys = kind === 'flows' ? ['roles', 'steps', 'branches'] : kind === 'markers' ? ['field', 'usages', 'roles', 'position'] : kind === 'endpoints' ? ['errors'] : []
  const data: Data = {}, children: Data = {}
  for (const [k, v] of Object.entries(input)) if (k !== 'version') (nestedKeys.includes(k) ? children : data)[k] = v
  if (kind === 'endpoints') {
    if (data.path !== undefined) data.pathKey = normalizePath(data.path)
    if (data.gatewayPath !== undefined) data.gatewayKey = data.gatewayPath && normalizePath(data.gatewayPath)
    assertNoSecret(data.request, data.response)
  }
  if (kind === 'events') assertNoSecret(data.payload)
  return { data, children }
}

async function assertUnique(tx: Tx, kind: Kind, d: Data, selfId?: number) {
  if (kind !== 'endpoints') return
  const twin = await tx.endpoint.findUnique({ where: { serviceId_method_pathKey: { serviceId: d.serviceId, method: d.method, pathKey: d.pathKey } }, include: { service: true } })
  if (twin && twin.id !== selfId)
    throw conflict('DUPLICATE', `This API already exists${twin.status === 'archived' ? ' (archived)' : ''}: “${twin.label}” (${twin.method} ${twin.path}).`, { existing: { id: twin.id, display: labelOf('endpoints', twin) } })
}

async function writeRoles(tx: Tx, owner: 'flow' | 'marker', id: number, appId: number, roles: { appRoleId: number; access: 'yes' | 'no' }[]) {
  await allActive(tx, 'app-roles', roles.map((r) => r.appRoleId), { appId })
  if (owner === 'flow') {
    await tx.flowRole.deleteMany({ where: { flowId: id } })
    await tx.flowRole.createMany({ data: roles.map((r) => ({ ...r, flowId: id })) })
  } else {
    await tx.markerRole.deleteMany({ where: { markerId: id } })
    await tx.markerRole.createMany({ data: roles.map((r) => ({ ...r, markerId: id })) })
  }
}

async function writeSteps(tx: Tx, flowId: number, c: Data) {
  if (!c.steps && !c.branches) return
  if (!c.steps || !c.branches) throw badRequest('Steps and what-ifs must be sent together.')
  const old = await tx.flowStep.findMany({ where: { flowId } })
  const known = new Set(old.map((s) => String(s.id)))
  const keys = c.steps.map((s: Data) => s.key)
  if (new Set(keys).size !== keys.length) throw badRequest('A step appears twice.')
  await allActive(tx, 'screens', c.steps.map((s: Data) => s.screenId))
  for (const s of c.steps) await allActive(tx, 'markers', s.markerIds, { screenId: s.screenId })

  await tx.flowBranch.deleteMany({ where: { from: { flowId } } })
  await tx.flowStepMarker.deleteMany({ where: { step: { flowId } } })
  await tx.flowStep.deleteMany({ where: { flowId, id: { notIn: keys.filter((k: string) => known.has(k)).map(Number) } } })
  const idOfKey = new Map<string, number>()
  for (const [i, s] of c.steps.entries()) {
    const data = { seq: i + 1, screenId: s.screenId, label: s.label }
    const row = known.has(s.key) ? await tx.flowStep.update({ where: { id: Number(s.key) }, data }) : await tx.flowStep.create({ data: { ...data, flowId } })
    idOfKey.set(s.key, row.id)
    await tx.flowStepMarker.createMany({ data: [...new Set<number>(s.markerIds)].map((markerId, n) => ({ flowStepId: row.id, markerId, seq: n + 1 })) })
  }
  const step = (k: string) => idOfKey.get(k) ?? (() => { throw badRequest('A what-if points to a missing step.') })()
  await tx.flowBranch.createMany({ data: c.branches.map((b: Data) => ({ fromStepId: step(b.from), toStepId: b.to ? step(b.to) : null, conditionText: b.conditionText, resultText: b.resultText })) })
}

async function writeChildren(tx: Tx, kind: Kind, row: Row, c: Data) {
  if (kind === 'endpoints' && c.errors) {
    await tx.endpointError.deleteMany({ where: { endpointId: row.id } })
    await tx.endpointError.createMany({ data: c.errors.map((e: Data) => ({ ...e, endpointId: row.id })) })
  }
  if (kind === 'flows') {
    if (c.roles) await writeRoles(tx, 'flow', row.id, row.appId, c.roles)
    await writeSteps(tx, row.id, c)
  }
  if (kind === 'markers') {
    if (c.roles) await writeRoles(tx, 'marker', row.id, row.screen.appId, c.roles)
    if (c.field !== undefined) {
      await tx.markerField.deleteMany({ where: { markerId: row.id } })
      if (c.field && Object.values(c.field).some((v) => v != null)) {
        await existsActive(tx, 'columns', c.field.columnId)
        await tx.markerField.create({ data: { ...c.field, markerId: row.id } })
      }
    }
    if (c.usages) {
      await allActive(tx, 'endpoints', c.usages.map((u: Data) => u.endpointId))
      await tx.apiUsage.deleteMany({ where: { markerId: row.id } })
      await tx.apiUsage.createMany({ data: c.usages.map((u: Data, i: number) => ({ ...u, markerId: row.id, seq: i + 1 })) })
    }
    if (c.position) {
      const { versionId, ...p } = c.position
      const v = await tx.screenVersion.findUnique({ where: { id: versionId } })
      if (!v || v.screenId !== row.screenId || v.state === 'old') throw badRequest('This screenshot version can’t be edited anymore.')
      const pos = { ...p, notFound: false, ...(row.shape === 'point' && { w: 0, h: 0 }) }
      await tx.markerPosition.upsert({ where: { markerId_screenVersionId: { markerId: row.id, screenVersionId: versionId } }, create: { ...pos, markerId: row.id, screenVersionId: versionId }, update: pos })
      // Menaruh lagi tanda di versi yang sedang dicek membatalkan rencana arsipnya.
      if (v.state === 'review' && row.archivedReason) await tx.marker.update({ where: { id: row.id }, data: { archivedReason: null } })
    }
  }
}

async function checkRefs(tx: Tx, kind: Kind, d: Data, appId: number | null) {
  for (const f of KINDS[kind].fields as readonly { name: string; ref?: string }[])
    if (f.ref && d[f.name] !== undefined) await existsActive(tx, f.ref as Kind, d[f.name], f.name === 'moduleId' ? { appId } : {})
}

const pick = (r: Data, keys: string[]) => JSON.stringify(keys.map((k) => r[k] ?? null))
const positionsIn = async (tx: Tx, r: Data) => {
  const v = await tx.screenVersion.findFirst({ where: { screenId: r.screenId, state: 'current' }, select: { id: true } })
  return (r.positions ?? []).filter((p: Data) => p.screenVersionId === v?.id)
}

/** Tabel "Perlu dicek ulang" di FSD. Nama biasa dan penjelasan tidak memicu apa pun. */
async function restale(tx: Tx, kind: Kind, before: Row | null, after: Row) {
  const changed = (keys: string[]) => !before || before.status !== after.status || pick(before, keys) !== pick(after, keys)
  if (kind === 'flows' && before && changed(['steps'])) await markStale(tx, [after.id], ['FE'])
  if (kind === 'markers') {
    const at = async (r: Row) => ({ ...r, positions: await positionsIn(tx, r) })
    // Menggeser tanda di versi yang belum dipakai belum mengubah apa pun bagi pembaca.
    const same = before && before.status === after.status && pick(await at(before), ['shape', 'kind', 'field', 'usages', 'roles', 'positions']) === pick(await at(after), ['shape', 'kind', 'field', 'usages', 'roles', 'positions'])
    if (!same) await markScreen(tx, after.screenId)
  }
  const nodes = await touchedNodes(tx, kind, after)
  if (nodes && before && changed(CONTRACT[kind]!)) {
    const sides: ('FE' | 'BE')[] = kind === 'endpoints' ? ['FE', 'BE'] : ['BE']
    await markReaching(tx, nodes, sides)
  }
  if (nodes && !before && kind === 'event-consumers') await markReaching(tx, nodes, ['BE'])
}
const CONTRACT: Partial<Record<Kind, string[]>> = {
  endpoints: ['method', 'path', 'gatewayPath', 'request', 'response', 'errorsKey'],
  events: ['name', 'topic', 'payload', 'producerServiceId'],
  'event-consumers': ['subscription'],
}
async function touchedNodes(tx: Tx, kind: Kind, row: Row): Promise<NodeKey[] | null> {
  if (kind === 'endpoints') return [`E${row.id}`]
  if (kind !== 'events' && kind !== 'event-consumers') return null
  const eventId = kind === 'events' ? row.id : row.eventId
  const [pub, sub] = await Promise.all([
    tx.traceStep.findMany({ where: { targetEventId: eventId }, select: { endpointId: true, consumerId: true } }),
    tx.eventConsumer.findMany({ where: { eventId, status: 'active' }, select: { id: true } }),
  ])
  return [...pub.map((s): NodeKey => (s.endpointId ? `E${s.endpointId}` : `C${s.consumerId!}`)), ...sub.map((s): NodeKey => `C${s.id}`)]
}

/** Id baris anak berganti saat disimpan ulang; bandingkan isinya saja. */
function comparable(kind: Kind, row: Row): Row {
  if (kind === 'endpoints') return { ...row, errorsKey: row.errors.map((e: Data) => [e.httpStatus, e.meaning, e.userSees]) }
  if (kind === 'markers') return { ...row, usages: row.usages.map((u: Data) => [u.endpointId, u.triggerType]) }
  if (kind === 'flows') {
    const seq = new Map(row.steps.map((s: Data) => [s.id, s.seq]))
    return { ...row, steps: row.steps.map((s: Data) => [s.screenId, s.label, s.markers.map((m: Data) => m.markerId), s.branches.map((b: Data) => [b.conditionText, seq.get(b.toStepId) ?? null, b.resultText])]) }
  }
  return row
}

export async function createIn(tx: Tx, user: CurrentUser, kind: Kind, body: unknown): Promise<Row> {
  const input = schemaFor(kind, 'create').parse(body) as Data
  const { data, children } = split(kind, input)
  // Tanpa posisi berarti "Belum ditempatkan", misalnya hasil import sebelum ada screenshot.
  if (kind === 'markers') await existsActive(tx, 'screens', data.screenId)
  const appId = kind === 'markers' ? (await tx.screen.findUniqueOrThrow({ where: { id: data.screenId } })).appId : (data.appId ?? null)
  assertWrite(user, kind, appId)
  await checkRefs(tx, kind, data, appId)
  await assertUnique(tx, kind, data)
  const { id } = await table(tx, kind).create({ data })
  await writeChildren(tx, kind, await find(tx, kind, id), children)
  const after = await find(tx, kind, id)
  await audit(tx, user, { appId: appIdOf(kind, after), entity: kind, entityId: id, action: 'create', after: snapshot(after) })
  await restale(tx, kind, null, comparable(kind, after))
  return after
}
export const create = (user: CurrentUser, kind: Kind, body: unknown) => inTx((tx) => createIn(tx, user, kind, body))

export async function patchIn(tx: Tx, user: CurrentUser, kind: Kind, id: number, body: unknown): Promise<Row> {
  const before = await find(tx, kind, id)
  const appId = appIdOf(kind, before)
  assertWrite(user, kind, appId)
  if (before.status === 'archived') throw conflict('ARCHIVED', 'This is already archived.')
  const input = schemaFor(kind, 'patch').parse(body) as Data
  const { data, children } = split(kind, input)
  await checkRefs(tx, kind, data, appId)
  if (kind === 'endpoints') await assertUnique(tx, kind, { ...before, ...data }, id)
  const { count } = await table(tx, kind).updateMany({ where: { id, version: input.version }, data: { ...data, version: { increment: 1 } } })
  if (!count) throw staleVersion()
  await writeChildren(tx, kind, { ...before, ...data }, children)
  const after = await find(tx, kind, id)
  await audit(tx, user, { appId, entity: kind, entityId: id, action: 'update', before: snapshot(before), after: snapshot(after) })
  await restale(tx, kind, comparable(kind, before), comparable(kind, after))
  return after
}
export const patch = (user: CurrentUser, kind: Kind, id: number, body: unknown) => inTx((tx) => patchIn(tx, user, kind, id, body))

export async function archive(user: CurrentUser, kind: Kind, id: number, input: { version: number; reason: string }) {
  return inTx(async (tx) => {
    const before = await find(tx, kind, id)
    const appId = appIdOf(kind, before)
    // SRS: mengarsipkan milik admin. Pengecualian: tanda, karena FSD memintanya dari editor saat ganti screenshot.
    if (kind === 'markers') assertWrite(user, kind, appId)
    else assertCan(user.isAdmin, 'Only admins can archive this.')
    if (before.status === 'archived') throw conflict('ARCHIVED', 'This is already archived.')

    const g = await loadGraph(tx)
    if (kind !== 'markers' && kind !== 'flows') {
      const users = usagesOf(g, kind, id).filter((u) => !u.maybe)
      const roles = kind === 'app-roles' ? await tx.flowRole.count({ where: { appRoleId: id, flow: { status: 'active' } } }) + await tx.markerRole.count({ where: { appRoleId: id, marker: { status: 'active' } } }) : 0
      if (users.length || roles)
        throw conflict('IN_USE', `Still used in ${users.length + roles} places, so it can’t be archived.`, { usages: users })
    }

    const bump = async (data: Data) => {
      const { count } = await table(tx, kind).updateMany({ where: { id, version: input.version }, data: { ...data, version: { increment: 1 } } })
      if (!count) throw staleVersion()
    }
    // Saat versi baru sedang dicek, pembaca masih memakai versi lama: tanda baru diarsipkan ketika versi itu dipakai.
    const review = kind === 'markers' ? await tx.screenVersion.findFirst({ where: { screenId: before.screenId, state: 'review' } }) : null
    if (review) {
      await bump({ archivedReason: input.reason })
      await tx.markerPosition.deleteMany({ where: { markerId: id, screenVersionId: review.id } })
    } else await bump({ status: 'archived', archivedReason: input.reason, archivedAt: new Date() })

    const after = await find(tx, kind, id)
    await audit(tx, user, { appId, entity: kind, entityId: id, action: review ? 'archive-planned' : 'archive', before: snapshot(before), after: snapshot(after) })
    if (!review && kind === 'markers') await markScreen(tx, before.screenId)
    if (kind === 'event-consumers') await markReaching(tx, (await touchedNodes(tx, kind, before)) ?? [], ['BE'])
    return after
  })
}

export async function restore(user: CurrentUser, kind: Kind, id: number, input: { version: number }) {
  return inTx(async (tx) => {
    const before = await find(tx, kind, id)
    assertCan(user.isAdmin, 'Only admins can restore.')
    await checkRefs(tx, kind, before, appIdOf(kind, before))
    if (kind === 'markers') await existsActive(tx, 'screens', before.screenId)
    const { count } = await table(tx, kind).updateMany({ where: { id, version: input.version, status: 'archived' }, data: { status: 'active', archivedReason: null, archivedAt: null, version: { increment: 1 } } })
    if (!count) throw staleVersion()
    const after = await find(tx, kind, id)
    await audit(tx, user, { appId: appIdOf(kind, after), entity: kind, entityId: id, action: 'restore', before: snapshot(before), after: snapshot(after) })
    if (kind === 'markers') await markScreen(tx, after.screenId)
    if (kind === 'event-consumers') await markReaching(tx, (await touchedNodes(tx, kind, after)) ?? [], ['BE'])
    return after
  })
}

import type { HttpMethod, MarkerKind, StepType, TriggerType } from '@prisma/client'
import type { Tx } from '@/lib/db'

/**
 * Seluruh hubungan antar data dalam bentuk peta di memori. "Dipakai di mana", cek dampak,
 * daftar aturan, peta sistem, dan penanda "perlu dicek" semuanya dihitung dari sini.
 *
 * ponytail: memuat semua hubungan sekaligus (jumlah query tetap, berapa pun dalamnya jejak).
 * Wajar untuk ±2.000 API; bila jauh lebih besar, ganti ke satu query per tingkat.
 */
export type NodeKey = `E${number}` | `C${number}`
export type GStep = {
  id: number; owner: NodeKey; seq: number; type: StepType; description: string; isAsync: boolean; onFailure: string | null
  endpointId: number | null; tableId: number | null; eventId: number | null; columnIds: number[]
}
export type GMarker = {
  id: number; screenId: number; label: string; kind: MarkerKind; validation: string | null; columnId: number | null
  yes: string[]; no: string[]
}
export type GFlow = {
  id: number; appId: number; moduleId: number | null; name: string; yes: string[]; no: string[]
  feChecked: boolean
  steps: { id: number; screenId: number; markerIds: number[] }[]
}
export type Graph = {
  apps: Map<number, { id: number; code: string; name: string }>
  services: Map<number, { id: number; code: string; label: string; ownerTeam: string | null }>
  endpoints: Map<number, { id: number; serviceId: number; label: string; method: HttpMethod; path: string }>
  tables: Map<number, { id: number; serviceId: number; name: string; label: string }>
  columns: Map<number, { id: number; tableId: number; name: string; label: string }>
  events: Map<number, { id: number; producerServiceId: number; name: string; label: string }>
  consumers: Map<number, { id: number; eventId: number; serviceId: number; subscription: string }>
  screens: Map<number, { id: number; appId: number; name: string; route: string }>
  markers: Map<number, GMarker>
  flows: Map<number, GFlow>
  usages: { markerId: number; endpointId: number; trigger: TriggerType }[]
  steps: GStep[]
  stepsOf: Map<NodeKey, GStep[]>
}

const byId = <T extends { id: number }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]))
export function groupBy<T, K>(rows: Iterable<T>, key: (r: T) => K) {
  const m = new Map<K, T[]>()
  for (const r of rows) {
    const k = key(r)
    const list = m.get(k)
    if (list) list.push(r)
    else m.set(k, [r])
  }
  return m
}

export async function loadGraph(tx: Tx): Promise<Graph> {
  const where = { status: 'active' as const }
  const [apps, services, endpoints, tables, columns, events, consumers, screens, markerRows, flowRows, usageRows, stepRows] = await Promise.all([
    tx.app.findMany({ where, select: { id: true, code: true, name: true }, orderBy: { name: 'asc' } }),
    tx.service.findMany({ where, select: { id: true, code: true, label: true, ownerTeam: true }, orderBy: { code: 'asc' } }),
    tx.endpoint.findMany({ where, select: { id: true, serviceId: true, label: true, method: true, path: true }, orderBy: [{ path: 'asc' }, { method: 'asc' }] }),
    tx.dbTable.findMany({ where, select: { id: true, serviceId: true, name: true, label: true }, orderBy: { name: 'asc' } }),
    tx.dbColumn.findMany({ where: { ...where, table: where }, select: { id: true, tableId: true, name: true, label: true }, orderBy: { name: 'asc' } }),
    tx.event.findMany({ where, select: { id: true, producerServiceId: true, name: true, label: true }, orderBy: { name: 'asc' } }),
    tx.eventConsumer.findMany({ where: { ...where, event: where }, select: { id: true, eventId: true, serviceId: true, subscription: true } }),
    tx.screen.findMany({ where, select: { id: true, appId: true, name: true, route: true }, orderBy: { name: 'asc' } }),
    tx.marker.findMany({
      where: { ...where, screen: where },
      select: { id: true, screenId: true, label: true, kind: true, field: { select: { validationText: true, columnId: true } }, roles: { select: { access: true, role: { select: { name: true } } } } },
      orderBy: { id: 'asc' },
    }),
    tx.flow.findMany({
      where,
      select: {
        id: true, appId: true, moduleId: true, name: true, feCheckedAt: true, feStale: true,
        roles: { select: { access: true, role: { select: { name: true } } } },
        steps: { select: { id: true, screenId: true, markers: { select: { markerId: true } } }, orderBy: { seq: 'asc' } },
      },
      orderBy: { name: 'asc' },
    }),
    tx.apiUsage.findMany({ select: { markerId: true, endpointId: true, triggerType: true }, orderBy: [{ markerId: 'asc' }, { seq: 'asc' }] }),
    tx.traceStep.findMany({ include: { columns: { select: { columnId: true } } }, orderBy: { seq: 'asc' } }),
  ])

  const roleNames = (rows: { access: 'yes' | 'no'; role: { name: string } }[]) => ({
    yes: rows.filter((r) => r.access === 'yes').map((r) => r.role.name),
    no: rows.filter((r) => r.access === 'no').map((r) => r.role.name),
  })
  const g = {
    apps: byId(apps), services: byId(services), endpoints: byId(endpoints), tables: byId(tables), columns: byId(columns),
    events: byId(events), consumers: byId(consumers), screens: byId(screens),
    markers: byId(markerRows.map(({ field, roles, ...m }): GMarker => ({ ...m, validation: field?.validationText ?? null, columnId: field?.columnId ?? null, ...roleNames(roles) }))),
    flows: byId(flowRows.map(({ roles, steps, feCheckedAt, feStale, ...f }): GFlow => ({
      ...f, ...roleNames(roles), feChecked: !!feCheckedAt && !feStale,
      steps: steps.map((s) => ({ id: s.id, screenId: s.screenId, markerIds: s.markers.map((m) => m.markerId) })),
    }))),
  }
  const usages = usageRows
    .filter((u) => g.markers.has(u.markerId) && g.endpoints.has(u.endpointId))
    .map((u) => ({ markerId: u.markerId, endpointId: u.endpointId, trigger: u.triggerType }))
  const steps = stepRows
    .map((s): GStep => ({
      id: s.id, owner: s.endpointId ? `E${s.endpointId}` : `C${s.consumerId!}`, seq: s.seq, type: s.type, description: s.description,
      isAsync: s.isAsync, onFailure: s.onFailure, endpointId: s.targetEndpointId, tableId: s.targetTableId, eventId: s.targetEventId,
      columnIds: s.columns.map((c) => c.columnId),
    }))
    .filter((s) => (s.owner[0] === 'E' ? g.endpoints.has(idOf(s.owner)) : g.consumers.has(idOf(s.owner))))
  return { ...g, usages, steps, stepsOf: groupBy(steps, (s) => s.owner) }
}

export const idOf = (k: NodeKey) => Number(k.slice(1))
export const serviceOf = (g: Graph, k: NodeKey) => g.services.get(k[0] === 'E' ? g.endpoints.get(idOf(k))!.serviceId : g.consumers.get(idOf(k))!.serviceId)
export const endpointName = (g: Graph, id: number) => {
  const e = g.endpoints.get(id)
  return e ? `${e.method} ${e.path}` : 'Archived API'
}
export const nodeName = (g: Graph, k: NodeKey) => {
  if (k[0] === 'E') return endpointName(g, idOf(k))
  const c = g.consumers.get(idOf(k))!
  return `${serviceOf(g, k)?.code} receives ${g.events.get(c.eventId)?.name}`
}
export const columnName = (g: Graph, id: number) => {
  const c = g.columns.get(id)
  return c ? `${g.tables.get(c.tableId)?.name}.${c.name}` : 'archived column'
}
export const markerName = (g: Graph, id: number) => {
  const m = g.markers.get(id)!
  return `${g.screens.get(m.screenId)?.name} › ${m.label}`
}

/** Langkah tanpa pilihan tanda dianggap memakai semua tanda di layarnya, supaya tidak ada yang terlewat. */
export const stepUses = (s: GFlow['steps'][number], m: GMarker) => (s.markerIds.length ? s.markerIds.includes(m.id) : s.screenId === m.screenId)
export const flowsOfMarker = (g: Graph, id: number) => {
  const m = g.markers.get(id)
  return m ? [...g.flows.values()].filter((f) => f.steps.some((s) => stepUses(s, m))) : []
}

export type Seed = { key: NodeKey; path: string[]; self?: boolean }
export type Hit = { key: NodeKey; depth: number; path: string[]; direct: boolean }

/** Menaik: siapa saja yang memanggil node ini, lewat API maupun event. Aman untuk panggilan melingkar. */
export function climb(g: Graph, seeds: Seed[]): Map<NodeKey, Hit> {
  const callers = groupBy(g.steps.filter((s) => s.type === 'call'), (s) => s.endpointId)
  const publishers = groupBy(g.steps.filter((s) => s.type === 'publish'), (s) => s.eventId)
  const hits = new Map<NodeKey, Hit>()
  const selves = new Set(seeds.filter((s) => s.self).map((s) => s.key))
  let level: Hit[] = []
  for (const s of seeds) if (!hits.has(s.key)) {
    const h = { key: s.key, depth: 1, path: s.path, direct: true }
    hits.set(s.key, h)
    level.push(h)
  }
  while (level.length) {
    const next: Hit[] = []
    for (const h of level) {
      const isEndpoint = h.key[0] === 'E'
      const eventId = isEndpoint ? null : g.consumers.get(idOf(h.key))!.eventId
      const from = isEndpoint ? callers.get(idOf(h.key)) : publishers.get(eventId)
      for (const s of from ?? []) {
        if (hits.has(s.owner)) continue
        const why = isEndpoint ? `${nodeName(g, s.owner)} calls ${nodeName(g, h.key)}` : `${nodeName(g, s.owner)} sends ${g.events.get(eventId!)?.name}`
        const n = { key: s.owner, depth: h.depth + 1, path: [...h.path, why], direct: selves.has(h.key) && isEndpoint }
        hits.set(s.owner, n)
        next.push(n)
      }
    }
    level = next
  }
  return hits
}

/** Flow yang pada akhirnya menjalankan node-node ini. */
export function flowsReaching(g: Graph, keys: NodeKey[]): Set<number> {
  const seeds = keys.filter((k) => (k[0] === 'E' ? g.endpoints : g.consumers).has(idOf(k))).map((key) => ({ key, path: [] }))
  const hits = climb(g, seeds)
  const markers = new Set(g.usages.filter((u) => hits.has(`E${u.endpointId}`)).map((u) => u.markerId))
  const out = new Set<number>()
  for (const id of markers) for (const f of flowsOfMarker(g, id)) out.add(f.id)
  return out
}

/** Menurun tanpa urutan: semua node yang dijalankan, untuk menyaring peta sistem. */
export function descend(g: Graph, start: NodeKey[]): Set<NodeKey> {
  const consumersOf = groupBy(g.consumers.values(), (c) => c.eventId)
  const seen = new Set(start)
  for (const k of seen) for (const s of g.stepsOf.get(k) ?? []) {
    if (s.type === 'call' && g.endpoints.has(s.endpointId!)) seen.add(`E${s.endpointId!}`)
    if (s.type === 'publish') for (const c of consumersOf.get(s.eventId!) ?? []) seen.add(`C${c.id}`)
  }
  return seen
}

export type TraceNode = {
  key: string
  kind: 'endpoint' | 'consumer' | 'rule' | 'read' | 'write' | 'event' | 'external'
  title: string
  sub: string
  service?: string
  /** Kalimat langkah yang membawa jejak ke sini. */
  description?: string
  onFailure?: string | null
  behind: boolean
  href?: string
  stop?: 'seen' | 'depth'
  children: TraceNode[]
}
export type Trace = { root: TraceNode; truncated: boolean }

const MAX_DEPTH = 20
// Cabang yang bertemu lagi digambar dua kali; batas ini mencegah diagram meledak.
const MAX_NODES = 600

/** Menurun: jejak end to end sebuah API, untuk ditampilkan. */
export function trace(g: Graph, endpointId: number): Trace {
  const consumersOf = groupBy(g.consumers.values(), (c) => c.eventId)
  let count = 0
  let truncated = false

  const node = (k: NodeKey, parentKey: string, trail: NodeKey[], behind: boolean, via?: GStep): TraceNode => {
    count++
    const svc = serviceOf(g, k)
    const isE = k[0] === 'E'
    const e = isE ? g.endpoints.get(idOf(k)) : undefined
    const n: TraceNode = {
      key: `${parentKey}/${k}`, kind: isE ? 'endpoint' : 'consumer', title: isE ? e!.label : (svc?.label ?? ''), sub: isE ? endpointName(g, idOf(k)) : (svc?.code ?? ''),
      service: svc?.code, description: via?.description, onFailure: via?.onFailure, behind,
      href: isE ? `/endpoints/${idOf(k)}` : `/reference/events/${g.consumers.get(idOf(k))!.eventId}`, children: [],
    }
    if (trail.includes(k)) return { ...n, stop: 'seen' }
    if (trail.length >= MAX_DEPTH || count > MAX_NODES) {
      truncated = true
      return { ...n, stop: 'depth' }
    }
    const path = [...trail, k]
    for (const s of g.stepsOf.get(k) ?? []) {
      const key = `${n.key}/s${s.id}`
      const base = { key, description: s.description, onFailure: s.onFailure, behind: behind || s.isAsync, children: [] as TraceNode[] }
      count++
      if (s.type === 'call' && g.endpoints.has(s.endpointId!)) n.children.push(node(`E${s.endpointId!}`, key, path, base.behind, s))
      else if (s.type === 'read' || s.type === 'write') {
        const t = g.tables.get(s.tableId!)
        const cols = s.columnIds.map((c) => g.columns.get(c)?.name).filter(Boolean).join(', ')
        n.children.push({ ...base, kind: s.type, title: `${s.type === 'read' ? 'Read' : 'Write'} ${t?.label ?? 'table'}`, sub: `${t?.name ?? ''}${cols ? ` (${cols})` : ''}`, href: `/reference/tables/${s.tableId}` })
      } else if (s.type === 'publish') {
        const ev = g.events.get(s.eventId!)
        n.children.push({
          ...base, kind: 'event', title: ev?.label ?? 'Event', sub: ev?.name ?? '', href: `/reference/events/${s.eventId}`,
          // Semua penerima event jalan di belakang: user tidak menunggunya.
          children: (consumersOf.get(s.eventId!) ?? []).map((c) => node(`C${c.id}`, key, path, true)),
        })
      } else n.children.push({ ...base, kind: s.type === 'rule' ? 'rule' : 'external', title: s.description, sub: s.type === 'rule' ? 'Rule' : 'External system' })
    }
    return n
  }
  const root = node(`E${endpointId}`, '', [], false)
  return { root, truncated }
}

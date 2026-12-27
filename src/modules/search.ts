import { db } from '@/lib/db'
import { groupBy, type Graph } from './graph'
import { likeEscape, parsePathQuery, pathWhere } from './path'
import { usagesOf, type Usage } from './usages'

export type SearchHit = { type: string; id: number; label: string; tech: string; note?: string | null; href: string; appId?: number }
export type EndpointUsage = { id: number; label: string; method: string; path: string; gatewayPath: string | null; service: string; usages: Usage[]; elsewhere: number }

const LIMIT = 50
export const SEARCH_TYPES = ['Flow', 'Page', 'Marker', 'API', 'Service', 'Table', 'Column', 'Event', 'Rule'] as const

/** Semua data yang nama, nama teknis, atau penjelasannya memuat kata itu. */
export async function searchWords(q: string, type?: string, app?: number): Promise<{ hits: SearchHit[]; elsewhere: number }> {
  const contains = likeEscape(q)
  const status = 'active' as const
  const like = (...fields: string[]) => ({ status, OR: fields.map((f) => ({ [f]: { contains } })) })
  const want = (t: (typeof SEARCH_TYPES)[number]) => !type || type === t
  const none = Promise.resolve([] as never[])
  const [tableName, columnName] = /^\w+\.\w+$/.test(q) ? q.split('.') : []

  const [flows, screens, markers, endpoints, services, tables, columns, events, rules] = await Promise.all([
    want('Flow') ? db.flow.findMany({ where: like('name', 'goal', 'startCondition', 'endCondition'), take: LIMIT }) : none,
    want('Page') ? db.screen.findMany({ where: like('name', 'route'), take: LIMIT }) : none,
    want('Marker') ? db.marker.findMany({ where: { status, screen: { status }, OR: [{ label: { contains } }, { description: { contains } }, { testId: { contains } }, { field: { OR: [{ validationText: { contains } }, { requestName: { contains } }] } }] }, include: { screen: true }, take: LIMIT }) : none,
    want('API') ? db.endpoint.findMany({ where: like('label', 'path', 'gatewayPath'), include: { service: true }, take: LIMIT }) : none,
    want('Service') ? db.service.findMany({ where: like('label', 'code', 'ownerTeam'), take: LIMIT }) : none,
    want('Table') ? db.dbTable.findMany({ where: like('label', 'name'), include: { service: true }, take: LIMIT }) : none,
    want('Column') ? db.dbColumn.findMany({ where: { status, table: { status }, OR: [{ label: { contains } }, { name: { contains } }, ...(tableName ? [{ name: columnName, table: { name: tableName } }] : [])] }, include: { table: true }, take: LIMIT }) : none,
    want('Event') ? db.event.findMany({ where: like('label', 'name', 'topic'), include: { producer: true }, take: LIMIT }) : none,
    want('Rule') ? db.traceStep.findMany({ where: { type: 'rule', description: { contains }, OR: [{ endpoint: { status } }, { consumer: { status } }] }, include: { endpoint: true, consumer: { include: { event: true } } }, take: LIMIT }) : none,
  ])
  const all: SearchHit[] = [
    ...flows.map((f) => ({ type: 'Flow', id: f.id, label: f.name, tech: '', note: f.goal, href: `/flows/${f.id}`, appId: f.appId })),
    ...screens.map((s) => ({ type: 'Page', id: s.id, label: s.name, tech: s.route, href: `/screens/${s.id}`, appId: s.appId })),
    ...markers.map((m) => ({ type: 'Marker', id: m.id, label: `${m.screen.name} › ${m.label}`, tech: m.testId ?? '', note: m.description, href: `/screens/${m.screenId}?marker=${m.id}`, appId: m.screen.appId })),
    ...endpoints.map((e) => ({ type: 'API', id: e.id, label: e.label, tech: `${e.method} ${e.path}`, note: e.service.code, href: `/endpoints/${e.id}` })),
    ...services.map((s) => ({ type: 'Service', id: s.id, label: s.label, tech: s.code, note: s.ownerTeam, href: `/reference/services/${s.id}` })),
    ...tables.map((t) => ({ type: 'Table', id: t.id, label: t.label, tech: t.name, note: t.service.code, href: `/reference/tables/${t.id}` })),
    ...columns.map((c) => ({ type: 'Column', id: c.id, label: c.label, tech: `${c.table.name}.${c.name}`, href: `/reference/columns/${c.id}` })),
    ...events.map((e) => ({ type: 'Event', id: e.id, label: e.label, tech: e.name, note: e.producer.code, href: `/reference/events/${e.id}` })),
    ...rules.map((r) => ({ type: 'Rule', id: r.id, label: r.description, tech: r.endpoint ? `${r.endpoint.method} ${r.endpoint.path}` : (r.consumer?.event.name ?? ''), href: r.endpointId ? `/endpoints/${r.endpointId}` : `/reference/events/${r.consumer?.eventId}` })),
  ]
  // Data bersama tidak punya aplikasi, jadi selalu ikut.
  const hits = all.filter((h) => !app || !h.appId || h.appId === app)
  return { hits, elsewhere: all.length - hits.length }
}

export type UsageFilter = { app?: number; service?: string; method?: string; screen?: number; role?: string }

/** Pemakai semua API pada sebuah path dan turunannya. null bila yang diketik bukan path. */
export async function searchPath(g: Graph, q: string, f: UsageFilter = {}): Promise<EndpointUsage[] | null> {
  const p = parsePathQuery(q)
  if (!p) return null
  const method = p.method ?? f.method
  const rows = await db.endpoint.findMany({
    where: { status: 'active', ...pathWhere(p.key), ...(method && { method: method as never }), ...(f.service && { service: { code: f.service } }) },
    include: { service: true }, orderBy: [{ pathKey: 'asc' }, { method: 'asc' }],
  })
  return rows.map((e) => {
    const all = usagesOf(g, 'endpoints', e.id).filter((u) => (!f.screen || u.screenId === f.screen) && (!f.role || u.roles.includes(f.role)))
    const usages = all.filter((u) => !f.app || !u.appId || u.appId === f.app)
    return { id: e.id, label: e.label, method: e.method, path: e.path, gatewayPath: e.gatewayPath, service: e.service.code, usages, elsewhere: all.length - usages.length }
  }).filter((e) => !(f.screen || f.role) || e.usages.length + e.elsewhere > 0)
}

export const EMPTY_USAGE = 'No users recorded. That does not mean it is safe to delete, so check the code and logs too.'
export const groupHits = (hits: SearchHit[]) => groupBy(hits, (h) => h.type)

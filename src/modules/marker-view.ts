import type { MarkerView } from '@/components/marker-detail'
import { db } from '@/lib/db'
import { trace, type Graph, type Trace } from './graph'
import type { Prisma } from '@prisma/client'
import type { MARKER_INCLUDE } from './flows'
import { usagesOf } from './usages'

type Row = Prisma.MarkerGetPayload<{ include: typeof MARKER_INCLUDE }>

/** Isi panel detail untuk sekumpulan tanda, beserta jejak setiap API yang dipanggilnya. */
export async function markerViews(g: Graph, rows: Row[]): Promise<{ views: Record<number, MarkerView>; traces: Record<number, Trace> }> {
  const ids = [...new Set(rows.flatMap((m) => m.usages.map((u) => u.endpointId)))].filter((id) => g.endpoints.has(id))
  const contracts = new Map((await db.endpoint.findMany({ where: { id: { in: ids } }, select: { id: true, request: true, response: true, errors: { select: { httpStatus: true, meaning: true, userSees: true } } } })).map((e) => [e.id, e]))
  const withRoles = new Set((await db.appRole.findMany({ where: { status: 'active' }, select: { appId: true }, distinct: ['appId'] })).map((r) => r.appId))
  const others = (kind: 'endpoints' | 'columns', id: number, self: number) => usagesOf(g, kind, id).filter((u) => !u.maybe && !u.href.endsWith(`?marker=${self}`)).map((u) => ({ label: u.label, href: u.href }))
  const views = Object.fromEntries(rows.map((m) => [m.id, {
    id: m.id, label: m.label, description: m.description, kind: m.kind,
    yes: m.roles.filter((r) => r.access === 'yes').map((r) => r.role.name), no: m.roles.filter((r) => r.access === 'no').map((r) => r.role.name),
    noRoles: !m.roles.length && !withRoles.has(g.screens.get(m.screenId)?.appId ?? 0),
    field: m.field && { validationText: m.field.validationText, requestName: m.field.requestName, column: m.field.column && { id: m.field.column.id, name: `${m.field.column.table.name}.${m.field.column.name}`, usedBy: others('columns', m.field.column.id, m.id) } },
    usages: m.usages.map((u) => ({
      endpointId: u.endpointId, triggerType: u.triggerType, label: u.endpoint.label, tech: `${u.endpoint.method} ${u.endpoint.path}`, service: u.endpoint.service.code, serviceLabel: u.endpoint.service.label,
      usedBy: others('endpoints', u.endpointId, m.id), errors: contracts.get(u.endpointId)?.errors ?? [], request: contracts.get(u.endpointId)?.request ?? null, response: contracts.get(u.endpointId)?.response ?? null,
    })),
  } satisfies MarkerView]))
  return { views, traces: Object.fromEntries(ids.map((id) => [id, trace(g, id)])) }
}

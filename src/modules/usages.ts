import { columnName, endpointName, flowsOfMarker, idOf, markerName, nodeName, serviceOf, stepUses, type Graph, type GStep, type NodeKey } from './graph'
import { TRIGGERS, type Kind } from './kinds'

export type Usage = {
  kind: 'layar' | 'service' | 'data'
  label: string
  href: string
  how: string
  appId?: number
  appName?: string
  screenId?: number
  service?: string
  roles: string[]
  flows: string[]
  /** Jejak hanya mencatat tabelnya, bukan kolomnya. */
  maybe?: boolean
}

const nodeHref = (g: Graph, k: NodeKey) => (k[0] === 'E' ? `/endpoints/${idOf(k)}` : `/reference/events/${g.consumers.get(idOf(k))!.eventId}`)

export function markerUsage(g: Graph, markerId: number, how: string): Usage {
  const m = g.markers.get(markerId)!
  const s = g.screens.get(m.screenId)!
  return {
    kind: 'layar', label: markerName(g, markerId), href: `/screens/${s.id}?marker=${m.id}`, how,
    appId: s.appId, appName: g.apps.get(s.appId)?.name, screenId: s.id, roles: m.yes, flows: flowsOfMarker(g, markerId).map((f) => f.name),
  }
}
const stepUsage = (g: Graph, s: GStep, how: string, maybe = false): Usage => ({
  kind: 'service', label: nodeName(g, s.owner), href: nodeHref(g, s.owner), how, service: serviceOf(g, s.owner)?.code, roles: [], flows: [], maybe,
})
const data = (label: string, href: string, how: string): Usage => ({ kind: 'data', label, href, how, roles: [], flows: [] })

/** "Dipakai di mana" selalu dihitung dari hubungan, tidak pernah diketik (BR-03). */
export function usagesOf(g: Graph, kind: Kind, id: number): Usage[] {
  const steps = (test: (s: GStep) => boolean, how: (s: GStep) => string) => g.steps.filter(test).map((s) => stepUsage(g, s, how(s)))
  const verb = (s: GStep) => (s.type === 'read' ? 'Reads' : 'Writes')
  switch (kind) {
    case 'endpoints':
      return [
        ...g.usages.filter((u) => u.endpointId === id).map((u) => markerUsage(g, u.markerId, TRIGGERS[u.trigger])),
        ...steps((s) => s.type === 'call' && s.endpointId === id, (s) => s.description),
      ]
    case 'tables':
      return [
        ...steps((s) => s.tableId === id, verb),
        ...[...g.markers.values()].filter((m) => m.columnId && g.columns.get(m.columnId)?.tableId === id).map((m) => markerUsage(g, m.id, `Fills ${columnName(g, m.columnId!)}`)),
      ]
    case 'columns': {
      const tableId = g.columns.get(id)?.tableId
      return [
        ...steps((s) => s.columnIds.includes(id), verb),
        ...[...g.markers.values()].filter((m) => m.columnId === id).map((m) => markerUsage(g, m.id, 'Fills this column')),
        ...g.steps.filter((s) => s.tableId === tableId && !s.columnIds.length).map((s) => stepUsage(g, s, `${verb(s)} the table, column not recorded`, true)),
      ]
    }
    case 'events':
      return [
        ...steps((s) => s.eventId === id, () => 'Sends it'),
        ...[...g.consumers.values()].filter((c) => c.eventId === id).map((c): Usage => ({
          kind: 'service', label: g.services.get(c.serviceId)?.code ?? '', href: `/reference/events/${id}`, how: `Receives it through ${c.subscription}`, service: g.services.get(c.serviceId)?.code, roles: [], flows: [],
        })),
      ]
    case 'services':
      return [
        ...[...g.endpoints.values()].filter((e) => e.serviceId === id).map((e) => data(endpointName(g, e.id), `/endpoints/${e.id}`, 'API')),
        ...[...g.tables.values()].filter((t) => t.serviceId === id).map((t) => data(t.name, `/reference/tables/${t.id}`, 'Table')),
        ...[...g.events.values()].filter((e) => e.producerServiceId === id).map((e) => data(e.name, `/reference/events/${e.id}`, 'Event it sends')),
        ...[...g.consumers.values()].filter((c) => c.serviceId === id).map((c) => data(g.events.get(c.eventId)?.name ?? '', `/reference/events/${c.eventId}`, 'Event it receives')),
      ]
    case 'screens':
      return [...g.flows.values()].filter((f) => f.steps.some((s) => s.screenId === id)).map((f) => data(f.name, `/flows/${f.id}`, 'Flow'))
    case 'markers': {
      const m = g.markers.get(id)
      return m ? [...g.flows.values()].filter((f) => f.steps.some((s) => stepUses(s, m))).map((f) => data(f.name, `/flows/${f.id}`, 'Flow')) : []
    }
    case 'modules':
      return [...g.flows.values()].filter((f) => f.moduleId === id).map((f) => data(f.name, `/flows/${f.id}`, 'Flow'))
    case 'apps':
      return [
        ...[...g.screens.values()].filter((s) => s.appId === id).map((s) => data(s.name, `/screens/${s.id}`, 'Page')),
        ...[...g.flows.values()].filter((f) => f.appId === id).map((f) => data(f.name, `/flows/${f.id}`, 'Flow')),
      ]
    default:
      return []
  }
}

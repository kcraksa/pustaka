import { climb, descend, endpointName, flowsOfMarker, groupBy, idOf, markerName, nodeName, serviceOf, stepUses, type Graph, type NodeKey } from './graph'

export type Coverage = { checked: number; total: number; perApp: { appId: number; name: string; checked: number; total: number }[] }

/** Screen dihitung bila ada di minimal satu flow yang bagian FE-nya sudah dicek dan belum basi. */
export function coverage(g: Graph): Coverage {
  const done = new Set([...g.flows.values()].filter((f) => f.feChecked).flatMap((f) => f.steps.map((s) => s.screenId)))
  const perApp = [...g.apps.values()].map((a) => {
    const own = [...g.screens.values()].filter((s) => s.appId === a.id)
    return { appId: a.id, name: a.name, checked: own.filter((s) => done.has(s.id)).length, total: own.length }
  })
  return { checked: perApp.reduce((n, a) => n + a.checked, 0), total: perApp.reduce((n, a) => n + a.total, 0), perApp }
}
export const coverageText = (c: { checked: number; total: number }) => `${c.checked} of ${c.total} pages checked`

export type RuleRow = {
  key: string; type: 'Rule' | 'Validation'; text: string; where: string; href: string
  service: string | null; apps: number[]; flows: { id: number; name: string }[]; screens: { id: number; name: string }[]; roles: string[]
}
export type RuleFilter = { app?: number; flow?: number; screen?: number; service?: string; role?: string }

export function rules(g: Graph, f: RuleFilter = {}): RuleRow[] {
  const usagesBy = groupBy(g.usages, (u) => u.endpointId)
  const place = (markerIds: number[]) => {
    const flows = new Map<number, string>(), screens = new Map<number, string>(), roles = new Set<string>(), apps = new Set<number>()
    for (const id of new Set(markerIds)) {
      const m = g.markers.get(id)!
      const s = g.screens.get(m.screenId)!
      screens.set(s.id, s.name)
      apps.add(s.appId)
      m.yes.forEach((r) => roles.add(r))
      for (const w of flowsOfMarker(g, id)) {
        flows.set(w.id, w.name)
        apps.add(w.appId)
        w.yes.filter((r) => !m.no.includes(r)).forEach((r) => roles.add(r))
      }
    }
    const list = (m: Map<number, string>) => [...m].map(([id, name]) => ({ id, name }))
    return { apps: [...apps], flows: list(flows), screens: list(screens), roles: [...roles] }
  }
  const memo = new Map<NodeKey, ReturnType<typeof place>>()
  const placeNode = (k: NodeKey) => {
    if (!memo.has(k)) memo.set(k, place([...climb(g, [{ key: k, path: [] }]).keys()].filter((x) => x[0] === 'E').flatMap((x) => (usagesBy.get(idOf(x)) ?? []).map((u) => u.markerId))))
    return memo.get(k)!
  }
  const rows: RuleRow[] = [
    ...g.steps.filter((s) => s.type === 'rule').map((s): RuleRow => ({
      key: `rule-${s.id}`, type: 'Rule', text: s.description, where: nodeName(g, s.owner), service: serviceOf(g, s.owner)?.code ?? null,
      href: s.owner[0] === 'E' ? `/endpoints/${idOf(s.owner)}` : `/reference/events/${g.consumers.get(idOf(s.owner))!.eventId}`, ...placeNode(s.owner),
    })),
    ...[...g.markers.values()].filter((m) => m.validation).map((m): RuleRow => ({
      key: `field-${m.id}`, type: 'Validation', text: m.validation!, where: markerName(g, m.id), service: null, href: `/screens/${m.screenId}?marker=${m.id}`, ...place([m.id]),
    })),
  ]
  return rows.filter((r) =>
    (!f.app || r.apps.includes(f.app) || !r.apps.length) && (!f.flow || r.flows.some((x) => x.id === f.flow)) && (!f.screen || r.screens.some((x) => x.id === f.screen)) &&
    (!f.service || r.service === f.service) && (!f.role || r.roles.includes(f.role)))
}

export type Access = 'Yes' | 'No' | 'Unknown'
export const accessOf = (x: { yes: string[]; no: string[] }, role: string): Access => (x.yes.includes(role) ? 'Yes' : x.no.includes(role) ? 'No' : 'Unknown')
export type RoleMatrix = { appId: number; app: string; roles: string[]; rows: { key: string; type: 'flow' | 'aksi'; label: string; href: string; cells: Access[] }[] }[]

export function roleMatrix(g: Graph, roles: { appId: number; name: string }[], app?: number): RoleMatrix {
  return [...g.apps.values()].filter((a) => !app || a.id === app).map((a) => {
    const names = roles.filter((r) => r.appId === a.id).map((r) => r.name)
    const cells = (x: { yes: string[]; no: string[] }) => names.map((r) => accessOf(x, r))
    const actions = [...g.markers.values()].filter((m) => g.screens.get(m.screenId)?.appId === a.id && (m.kind === 'button' || m.yes.length + m.no.length > 0))
    const flows = [...g.flows.values()].filter((f) => f.appId === a.id)
    const placed = new Set<number>()
    const rows: RoleMatrix[number]['rows'] = []
    const action = (m: (typeof actions)[number], prefix: string) => rows.push({ key: `${prefix}M${m.id}`, type: 'aksi', label: markerName(g, m.id), href: `/screens/${m.screenId}?marker=${m.id}`, cells: cells(m) })
    for (const f of flows) {
      rows.push({ key: `F${f.id}`, type: 'flow', label: f.name, href: `/flows/${f.id}`, cells: cells(f) })
      for (const m of actions) if (f.steps.some((s) => stepUses(s, m))) {
        placed.add(m.id)
        action(m, `F${f.id}`)
      }
    }
    for (const m of actions) if (!placed.has(m.id)) action(m, '')
    return { appId: a.id, app: a.name, roles: names, rows }
  })
}

export type SystemMap = {
  nodes: { id: string; type: 'app' | 'service'; label: string; sub: string; href?: string }[]
  edges: { id: string; from: string; to: string; type: 'call' | 'event'; items: { label: string; href: string }[] }[]
}

export function systemMap(g: Graph, f: { app?: number; module?: number; flow?: number; service?: number } = {}): SystemMap {
  const flows = [...g.flows.values()].filter((x) => (!f.flow || x.id === f.flow) && (!f.module || x.moduleId === f.module))
  const narrowed = !!(f.flow || f.module)
  const usages = g.usages.filter((u) => {
    const m = g.markers.get(u.markerId)!
    const appId = g.screens.get(m.screenId)!.appId
    if (narrowed) return flows.some((x) => (!f.app || x.appId === f.app) && x.steps.some((s) => stepUses(s, m)))
    return !f.app || appId === f.app
  })
  const live: Set<NodeKey> = narrowed || f.app ? descend(g, usages.map((u) => `E${u.endpointId}` as const)) : new Set([...[...g.endpoints.keys()].map((i) => `E${i}` as const), ...[...g.consumers.keys()].map((i) => `C${i}` as const)])

  const edges = new Map<string, SystemMap['edges'][number]>()
  const link = (from: string, to: string, type: 'call' | 'event', label: string, href: string) => {
    if (from === to) return
    const id = `${from}-${type}-${to}`
    const e = edges.get(id) ?? { id, from, to, type, items: [] }
    if (!e.items.some((i) => i.label === label)) e.items.push({ label, href })
    edges.set(id, e)
  }
  for (const u of usages) {
    const appId = g.screens.get(g.markers.get(u.markerId)!.screenId)!.appId
    link(`a${appId}`, `s${g.endpoints.get(u.endpointId)!.serviceId}`, 'call', endpointName(g, u.endpointId), `/endpoints/${u.endpointId}`)
  }
  for (const s of g.steps) {
    if (!live.has(s.owner)) continue
    const from = `s${serviceOf(g, s.owner)!.id}`
    if (s.type === 'call' && g.endpoints.has(s.endpointId!)) link(from, `s${g.endpoints.get(s.endpointId!)!.serviceId}`, 'call', endpointName(g, s.endpointId!), `/endpoints/${s.endpointId}`)
    if (s.type === 'publish') for (const c of g.consumers.values()) if (c.eventId === s.eventId) link(from, `s${c.serviceId}`, 'event', g.events.get(s.eventId!)!.name, `/reference/events/${s.eventId}`)
  }
  // Penerima event tetap terlihat walau pengirimnya belum punya jejak.
  if (!narrowed && !f.app) for (const c of g.consumers.values()) {
    const ev = g.events.get(c.eventId)!
    link(`s${ev.producerServiceId}`, `s${c.serviceId}`, 'event', ev.name, `/reference/events/${ev.id}`)
  }
  let list = [...edges.values()]
  if (f.service) list = list.filter((e) => e.from === `s${f.service}` || e.to === `s${f.service}`)
  const ids = new Set(list.flatMap((e) => [e.from, e.to]))
  for (const k of live) if (!f.service) ids.add(`s${serviceOf(g, k)!.id}`)
  if (f.service) ids.add(`s${f.service}`)
  else if (!narrowed && !f.app) for (const s of g.services.keys()) ids.add(`s${s}`)
  return {
    nodes: [
      ...[...g.apps.values()].filter((a) => ids.has(`a${a.id}`)).map((a) => ({ id: `a${a.id}`, type: 'app' as const, label: a.name, sub: 'App' })),
      ...[...g.services.values()].filter((s) => ids.has(`s${s.id}`)).map((s) => ({ id: `s${s.id}`, type: 'service' as const, label: s.label, sub: s.code, href: `/reference/services/${s.id}` })),
    ],
    edges: list,
  }
}


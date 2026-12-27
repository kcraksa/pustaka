import type { Prisma } from '@prisma/client'
import type { CurrentUser } from '@/lib/access'
import { inTx, type Tx } from '@/lib/db'
import { badRequest, notFound } from '@/lib/errors'
import { climb, columnName, endpointName, flowsOfMarker, groupBy, idOf, loadGraph, markerName, nodeName, serviceOf, type Graph, type NodeKey, type Seed } from './graph'
import { TRIGGERS, type ImpactEntity, type ImpactItem } from './kinds'
import { coverage, type Coverage } from './views'

export type ImpactRow = {
  key: string
  kind: 'API' | 'Event receiver' | 'Page'
  label: string
  tech: string
  href: string
  direct: boolean
  maybe: boolean
  path: string[]
  apps: string[]
  flows: string[]
  screens: string[]
  apis: string[]
  services: string[]
  roles: string[]
  teams: string[]
}
export type ImpactResult = {
  changes: { label: string; entity: ImpactEntity; entityId: number; changeType: string; note: string | null }[]
  rows: ImpactRow[]
  summary: Record<'flows' | 'screens' | 'apps' | 'apis' | 'services' | 'roles' | 'teams', string[]>
  coverage: Coverage
}

const uniq = (xs: Iterable<string | null | undefined>) => [...new Set([...xs].filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b))

type Start = { label: string; sure: Seed[]; maybe: Seed[]; markers: { id: number; path: string[] }[]; hide?: NodeKey }

function startOf(g: Graph, item: ImpactItem): Start {
  const id = item.entityId
  const must = <T>(v: T | undefined): T => {
    if (v === undefined) throw notFound('One of the items was not found or is archived.')
    return v
  }
  const touching = (tableId: number, what: string) => (s: Graph['steps'][number]): Seed => ({ key: s.owner, path: [`${nodeName(g, s.owner)} ${s.type === 'read' ? 'reads' : 'writes'} ${what}`] })
  const fields = (test: (columnId: number) => boolean) => [...g.markers.values()].filter((m) => m.columnId && test(m.columnId)).map((m) => ({ id: m.id, path: [`${markerName(g, m.id)} fills ${columnName(g, m.columnId!)}`] }))
  const consumers = (eventId: number): Seed[] => [...g.consumers.values()].filter((c) => c.eventId === eventId).map((c) => ({ key: `C${c.id}`, path: [nodeName(g, `C${c.id}`)] }))
  const publishers = (eventId: number): Seed[] => g.steps.filter((s) => s.eventId === eventId).map((s) => ({ key: s.owner, path: [`${nodeName(g, s.owner)} sends ${g.events.get(eventId)!.name}`] }))

  switch (item.entity) {
    case 'endpoint':
      must(g.endpoints.get(id))
      return { label: endpointName(g, id), sure: [{ key: `E${id}`, path: [], self: true }], maybe: [], markers: [], hide: `E${id}` }
    case 'table': {
      const t = must(g.tables.get(id))
      return { label: `Table ${t.name}`, sure: g.steps.filter((s) => s.tableId === id).map(touching(id, t.name)), maybe: [], markers: fields((c) => g.columns.get(c)?.tableId === id) }
    }
    case 'column': {
      const c = must(g.columns.get(id))
      const name = columnName(g, id)
      return {
        label: `Column ${name}`,
        sure: g.steps.filter((s) => s.columnIds.includes(id)).map(touching(c.tableId, name)),
        // Jejaknya hanya mencatat tabel: belum tentu menyentuh kolom ini.
        maybe: g.steps.filter((s) => s.tableId === c.tableId && !s.columnIds.length).map(touching(c.tableId, `${g.tables.get(c.tableId)!.name}, column not recorded`)),
        markers: fields((x) => x === id),
      }
    }
    case 'event':
      return { label: `Event ${must(g.events.get(id)).name}`, sure: [...publishers(id), ...consumers(id)], maybe: [], markers: [] }
    case 'rule': {
      const s = must(g.steps.find((x) => x.id === id && x.type === 'rule'))
      return { label: s.description, sure: [{ key: s.owner, path: [`${nodeName(g, s.owner)} runs this rule`] }], maybe: [], markers: [] }
    }
    case 'marker':
      must(g.markers.get(id))
      return { label: markerName(g, id), sure: [], maybe: [], markers: [{ id, path: ['This is what changes'] }] }
    case 'service': {
      const svc = must(g.services.get(id))
      const own = (k: NodeKey): Seed => ({ key: k, path: [`${nodeName(g, k)} belongs to ${svc.code}`], self: true })
      const tables = new Set([...g.tables.values()].filter((t) => t.serviceId === id).map((t) => t.id))
      return {
        label: `Service ${svc.code}`,
        sure: [
          ...[...g.endpoints.values()].filter((e) => e.serviceId === id).map((e) => own(`E${e.id}`)),
          ...[...g.consumers.values()].filter((c) => c.serviceId === id).map((c) => own(`C${c.id}`)),
          ...g.steps.filter((s) => s.tableId && tables.has(s.tableId)).map((s) => touching(s.tableId!, g.tables.get(s.tableId!)!.name)(s)),
          ...[...g.events.values()].filter((e) => e.producerServiceId === id).flatMap((e) => consumers(e.id)),
        ],
        maybe: [],
        markers: fields((c) => tables.has(g.columns.get(c)?.tableId ?? 0)),
      }
    }
  }
}

/** Selalu menghitung semua aplikasi: tidak ada parameter filter di sini dengan sengaja (UAT-16). */
export function computeImpact(g: Graph, items: ImpactItem[]): ImpactResult {
  const rows = new Map<string, ImpactRow>()
  // Pasti mengalahkan mungkin, langsung mengalahkan tidak langsung.
  const rank = (r: ImpactRow) => (r.maybe ? 2 : 0) + (r.direct ? 0 : 1)
  const put = (r: ImpactRow) => {
    const old = rows.get(r.key)
    if (!old || rank(r) < rank(old)) rows.set(r.key, r)
  }
  const usagesBy = groupBy(g.usages, (u) => u.endpointId)
  const flowMemo = new Map<NodeKey, string[]>()
  const nodeFlows = (k: NodeKey) => {
    let f = flowMemo.get(k)
    if (!f) {
      const up = climb(g, [{ key: k, path: [] }])
      f = uniq([...up.keys()].filter((x) => x[0] === 'E').flatMap((x) => (usagesBy.get(idOf(x)) ?? []).flatMap((u) => flowsOfMarker(g, u.markerId).map((w) => w.name))))
      flowMemo.set(k, f)
    }
    return f
  }
  const markerRow = (id: number, direct: boolean, maybe: boolean, path: string[], label: string, via?: NodeKey) => {
    const m = g.markers.get(id)!
    const s = g.screens.get(m.screenId)!
    const flows = flowsOfMarker(g, id)
    const svc = via && serviceOf(g, via)
    put({
      key: `M${id}`, kind: 'Page', label: markerName(g, id), tech: s.route, href: `/screens/${s.id}?marker=${id}`, direct, maybe, path: [label, ...path],
      apps: uniq([g.apps.get(s.appId)?.name, ...flows.map((f) => g.apps.get(f.appId)?.name)]), flows: uniq(flows.map((f) => f.name)), screens: [s.name],
      apis: via ? [nodeName(g, via)] : [], services: uniq([svc?.code]), roles: uniq([...m.yes, ...flows.flatMap((f) => f.yes)].filter((r) => !m.no.includes(r))), teams: uniq([svc?.ownerTeam]),
    })
  }

  const changes = items.map((item) => {
    const start = startOf(g, item)
    for (const m of start.markers) markerRow(m.id, true, false, m.path, start.label)
    for (const [seeds, maybe] of [[start.sure, false], [start.maybe, true]] as const) {
      for (const h of climb(g, seeds).values()) {
        const isE = h.key[0] === 'E'
        const svc = serviceOf(g, h.key)
        if (h.key !== start.hide) put({
          key: h.key, kind: isE ? 'API' : 'Event receiver', label: isE ? g.endpoints.get(idOf(h.key))!.label : nodeName(g, h.key), tech: isE ? nodeName(g, h.key) : (svc?.code ?? ''),
          href: isE ? `/endpoints/${idOf(h.key)}` : `/reference/events/${g.consumers.get(idOf(h.key))!.eventId}`,
          direct: h.direct, maybe, path: [start.label, ...h.path], apps: [], flows: nodeFlows(h.key), screens: [], apis: isE ? [nodeName(g, h.key)] : [],
          services: uniq([svc?.code]), roles: [], teams: uniq([svc?.ownerTeam]),
        })
        if (isE) for (const u of usagesBy.get(idOf(h.key)) ?? [])
          markerRow(u.markerId, h.depth === 1, maybe, [...h.path, `${markerName(g, u.markerId)} calls ${nodeName(g, h.key)} (${TRIGGERS[u.trigger].toLowerCase()})`], start.label, h.key)
      }
    }
    return { label: start.label, entity: item.entity, entityId: item.entityId, changeType: item.changeType, note: item.note }
  })

  const list = [...rows.values()].sort((a, b) => rank(a) - rank(b) || a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label))
  const all = (k: 'flows' | 'screens' | 'apps' | 'apis' | 'services' | 'roles' | 'teams') => uniq(list.flatMap((r) => r[k]))
  return {
    changes, rows: list,
    summary: { flows: all('flows'), screens: all('screens'), apps: all('apps'), apis: uniq(list.filter((r) => r.kind === 'API').map((r) => r.tech)), services: all('services'), roles: all('roles'), teams: all('teams') },
    coverage: coverage(g),
  }
}

export async function saveAnalysis(user: CurrentUser, input: { title: string; note: string | null; items: ImpactItem[] }) {
  if (!input.items.length) throw badRequest('Choose at least one change.')
  return inTx(async (tx) => {
    // Dihitung ulang di server: hasil tersimpan tidak boleh berasal dari browser.
    const result = computeImpact(await loadGraph(tx), input.items)
    const row = await tx.analysis.create({
      data: { title: input.title, note: input.note, createdBy: user.id, resultSnapshot: result as unknown as Prisma.InputJsonValue, items: { create: input.items } },
      include: { items: true },
    })
    await tx.auditLog.create({ data: { entity: 'analyses', entityId: row.id, action: 'create', after: { title: row.title, note: row.note, items: row.items } as unknown as Prisma.InputJsonValue, userId: user.id } })
    return row
  })
}

export type ImpactDiff = { added: ImpactRow[]; removed: ImpactRow[]; changed: string[]; error?: string }

/** Hasil lama tidak disentuh; selisihnya hanya ditampilkan (UAT-12). */
export function diffImpact(before: ImpactResult, after: ImpactResult): ImpactDiff {
  const old = new Map(before.rows.map((r) => [r.key, r]))
  const now = new Map(after.rows.map((r) => [r.key, r]))
  const essence = (r: ImpactRow) => JSON.stringify([r.label, r.tech, r.direct, r.maybe, r.path, r.flows, r.roles, r.teams])
  return {
    added: after.rows.filter((r) => !old.has(r.key)),
    removed: before.rows.filter((r) => !now.has(r.key)),
    changed: after.rows.filter((r) => old.has(r.key) && essence(old.get(r.key)!) !== essence(r)).map((r) => r.key),
  }
}

export async function openAnalysis(tx: Tx, id: number) {
  const a = await tx.analysis.findUnique({ where: { id }, include: { items: true, user: { select: { name: true } } } })
  if (!a) throw notFound()
  return { ...a, result: a.resultSnapshot as unknown as ImpactResult }
}

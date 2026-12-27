import { db } from '@/lib/db'
import { notFound } from '@/lib/errors'
import { flowDetail } from './flows'
import { loadGraph, trace, type TraceNode } from './graph'
import { openAnalysis, type ImpactResult } from './impact'
import { MARKER_KINDS, TRIGGERS } from './kinds'
import { EMPTY_USAGE, searchPath, searchWords } from './search'
import { flowStatus } from './status'
import { coverage, coverageText } from './views'

const UNKNOWN = 'Unknown'
/** Teks pengguna tidak boleh merusak susunan tabel atau menjadi HTML di pembaca Markdown. */
const md = (v: unknown) => String(v ?? '').replace(/\r?\n/g, ' ').replace(/[\\|`*_<>[\]]/g, '\\$&')
const table = (head: string[], rows: unknown[][]) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(md).join(' | ')} |`)].join('\n')
export function csv(rows: unknown[][]) {
  const cell = (v: unknown) => {
    const s = String(v ?? '')
    // Awalan ini dibaca Excel sebagai rumus.
    return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
  }
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n')
}

function traceLines(n: TraceNode, depth = 0): { depth: number; text: string; tech: string; behind: boolean; onFailure: string }[] {
  const what = n.kind === 'endpoint' && depth ? `Call ${n.title}` : n.kind === 'event' ? `Send ${n.title}` : n.kind === 'consumer' ? `Received by ${n.title}` : n.title
  const stop = n.stop === 'seen' ? ' (already shown above)' : n.stop === 'depth' ? ' (cut off)' : ''
  const isRoot = n.kind === 'endpoint' || n.kind === 'consumer'
  return [{ depth, text: what + stop, tech: n.sub, behind: n.behind, onFailure: isRoot && !depth ? '' : (n.onFailure ?? (n.kind === 'rule' || n.kind === 'consumer' ? '' : UNKNOWN)) }, ...n.children.flatMap((c) => traceLines(c, depth + 1))]
}

export async function exportFlow(id: number, format: 'md' | 'csv') {
  const [f, g] = await Promise.all([flowDetail(id), loadGraph(db)])
  const items = f.steps.map((s) => {
    const picked = new Set(s.markers.map((m) => m.markerId))
    return { step: s, markers: s.screen.markers.filter((m) => !picked.size || picked.has(m.id)) }
  })
  const stepName = (s: (typeof f.steps)[number]) => s.label ?? s.screen.name
  if (format === 'csv') return csv([
    ['Step', 'App', 'Page', 'Marker', 'Type', 'Description', 'Validation', 'Column', 'When', 'API', 'Service'],
    ...items.flatMap(({ step, markers }) => (markers.length ? markers : [null]).flatMap((m) => (m?.usages.length ? m.usages : [null]).map((u) => [
      `${step.seq}. ${stepName(step)}`, step.screen.app.name, step.screen.name, m?.label, m && MARKER_KINDS[m.kind], m?.description, m?.field?.validationText,
      m?.field?.column && `${m.field.column.table.name}.${m.field.column.name}`, u && TRIGGERS[u.triggerType], u && `${u.endpoint.method} ${u.endpoint.path}`, u?.endpoint.service.code,
    ]))),
  ])
  const withRoles = await db.appRole.count({ where: { appId: f.appId, status: 'active' } })
  const out = [
    `# ${md(f.name)}`, `App: ${md(f.app.name)} · Module: ${md(f.module?.name ?? UNKNOWN)} · Status: ${flowStatus(f)}`, md(f.goal ?? `Goal: ${UNKNOWN}`),
    `- Starts when: ${md(f.startCondition ?? UNKNOWN)}\n- Ends when: ${md(f.endCondition ?? UNKNOWN)}${withRoles ? `\n- Role: ${md(f.roles.filter((r) => r.access === 'yes').map((r) => r.role.name).join(', ') || UNKNOWN)}` : ''}`,
  ]
  const seq = new Map(f.steps.map((s) => [s.id, s]))
  const shown = new Set<number>()
  for (const { step, markers } of items) {
    out.push(`## ${step.seq}. ${md(stepName(step))}`, `Page: ${md(step.screen.name)} (${md(step.screen.app.name)}, ${md(step.screen.route)})`)
    if (markers.length) out.push(table(['Marker', 'Type', 'Description', 'Validation', 'API'], markers.map((m) => [m.label, MARKER_KINDS[m.kind], m.description ?? UNKNOWN, m.field ? (m.field.validationText ?? UNKNOWN) : '', m.usages.map((u) => `${u.endpoint.method} ${u.endpoint.path} (${TRIGGERS[u.triggerType].toLowerCase()})`).join(', ')])))
    if (step.branches.length) out.push('What if:', step.branches.map((b) => `- ${md(b.conditionText)}: ${md(b.toStepId ? `go to step ${seq.get(b.toStepId)?.seq}` : (b.resultText ?? 'end'))}${b.toStepId && b.resultText ? `, ${md(b.resultText)}` : ''}`).join('\n'))
    for (const u of markers.flatMap((m) => m.usages)) {
      if (shown.has(u.endpointId) || !g.endpoints.has(u.endpointId)) continue
      shown.add(u.endpointId)
      const t = trace(g, u.endpointId)
      out.push(`### Behind the scenes: ${md(`${u.endpoint.method} ${u.endpoint.path}`)}`, traceLines(t.root).map((l) => `${'  '.repeat(l.depth)}- ${md(l.text)}${l.tech ? ` · ${md(l.tech)}` : ''}${l.behind ? ' · Background' : ''}${l.onFailure ? ` · If it fails: ${md(l.onFailure)}` : ''}`).join('\n'))
      if (t.truncated) out.push('Cut off: too long to show in full.')
    }
  }
  return out.join('\n\n') + '\n'
}

export function impactDocument(title: string, note: string | null, date: Date, r: ImpactResult, format: 'md' | 'csv') {
  const level = (x: ImpactResult['rows'][number]) => `${x.direct ? 'Direct' : 'Indirect'}${x.maybe ? ' (maybe)' : ''}`
  if (format === 'csv') return csv([
    ['Affected', 'Code', 'Type', 'Impact', 'Why', 'App', 'Flow', 'Role', 'Team'],
    ...r.rows.map((x) => [x.label, x.tech, x.kind, level(x), x.path.join(' → '), x.apps.join(', '), x.flows.join(', '), x.roles.join(', '), x.teams.join(', ')]),
  ])
  const s = r.summary
  return [
    `# ${md(title)}`, `Checked ${date.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta' })} WIB`, ...(note ? [md(note)] : []),
    '## What changes', r.changes.map((c) => `- ${md(c.label)} (${md(c.changeType)})${c.note ? `: ${md(c.note)}` : ''}`).join('\n'),
    '## Affected', `Flows: ${s.flows.length}, pages: ${s.screens.length}, apps: ${s.apps.length}, APIs: ${s.apis.length}, roles: ${s.roles.length}, teams: ${s.teams.length}.`,
    table(['Affected', 'Impact', 'Why', 'Flow', 'Team'], r.rows.map((x) => [`${x.label} · ${x.tech}`, level(x), x.path.join(' → '), x.flows.join(', '), x.teams.join(', ')])),
    `Coverage: ${coverageText(r.coverage)}. Pages not added yet are not counted.`,
  ].join('\n\n') + '\n'
}

export async function exportAnalysis(id: number, format: 'md' | 'csv') {
  const a = await openAnalysis(db, id)
  return impactDocument(a.title, a.note, a.createdAt, a.result, format)
}

export async function exportSearch(q: string, format: 'md' | 'csv', filter: { app?: number; type?: string; service?: string; method?: string; role?: string; screen?: number }) {
  if (!q.trim()) throw notFound('Nothing to search for.')
  const g = await loadGraph(db)
  const foot = `Coverage: ${coverageText(coverage(g))}.`
  const paths = await searchPath(g, q, filter)
  const head = paths ? ['API', 'Service', 'Used by', 'App', 'When', 'Role', 'Flow'] : ['Type', 'Name', 'Code', 'Note']
  const rows: unknown[][] = paths
    ? paths.flatMap((e) => (e.usages.length ? e.usages : [null]).map((u) => [`${e.method} ${e.path}`, e.service, u?.label ?? (e.elsewhere ? `${e.elsewhere} in other apps` : EMPTY_USAGE), u?.appName, u?.how, u?.roles.join(', '), u?.flows.join(', ')]))
    : (await searchWords(q, filter.type, filter.app)).hits.map((h) => [h.type, h.label, h.tech, h.note])
  return format === 'csv' ? csv([head, ...rows]) : [`# Search results: ${md(q)}`, rows.length ? table(head, rows) : 'No results.', foot].join('\n\n') + '\n'
}

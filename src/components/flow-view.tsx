'use client'
import { ChevronsDownUp, ChevronsUpDown, Maximize2, Minimize2, Pencil } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import type { Trace } from '@/modules/graph'
import { MarkerDetail, type MarkerView } from './marker-detail'
import { MarkList, Shot, type Mark } from './shot'
import { flatten, NodeDetail, TraceView, type TraceItem } from './trace-view'

export type StepView = {
  id: number; seq: number; name: string; screenId: number; canEdit: boolean; screenName: string; route: string; app: string; switched: boolean
  version: { id: number; width: number; height: number } | null
  marks: Mark[]
  branches: { id: number; conditionText: string; resultText: string | null; toStepId: number | null }[]
}
export type FlowViewProps = { flowId: number;  steps: StepView[]; views: Record<number, MarkerView>; traces: Record<number, Trace>; roles: string[]; flowNo: string[]; checked: string }

type PanelName = 'steps' | 'shot' | 'detail' | 'trace'

export function FlowView({ flowId, steps, views, traces, roles, flowNo, checked }: FlowViewProps) {
  const q = useSearchParams()
  const [shut, setShut] = useState<PanelName[]>([])
  const [full, setFull] = useState(false)
  // Pilihan hidup di alamat halaman, jadi tautannya bisa dibagikan saat diskusi.
  const go = (next: Record<string, string | undefined>) => {
    const p = new URLSearchParams(q)
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k)
    window.history.replaceState(null, '', `?${p}`)
  }
  const step = steps.find((s) => s.id === Number(q.get('step'))) ?? steps[0]
  if (!step) return <p className="msg">No steps yet. Click Edit flow to add them.</p>
  const role = q.get('role') ?? ''
  const blocked = (id: number) => !!role && (flowNo.includes(role) || views[id].no.includes(role))
  const stepBlocked = (s: StepView) => !!role && (flowNo.includes(role) || (s.marks.length > 0 && s.marks.every((m) => blocked(m.id))))
  const marks = step.marks.map((m) => ({ ...m, dim: blocked(m.id) }))
  const marker = marks.find((m) => m.id === Number(q.get('marker')))
  const items: TraceItem[] = marks.flatMap((m) => views[m.id].usages.filter((u) => traces[u.endpointId]).map((u, i) => ({
    id: `m${m.id}.${i}`, from: { title: `${m.n}. ${m.label}`, sub: step.screenName }, lit: m.id === marker?.id, trace: traces[u.endpointId],
  })))
  const nodeId = q.get('node') ?? undefined
  const node = nodeId ? flatten(items).byKey.get(nodeId) : undefined
  const selectMarker = (id: number) => go({ step: String(step.id), marker: String(id), node: undefined })
  const isShut = (p: PanelName) => shut.includes(p)
  const panel = (name: PanelName, title: string, body: React.ReactNode, cls = '', extra?: React.ReactNode) => (
    <section className={`panel ${cls}${isShut(name) ? ' shut' : ''}`} aria-label={title}>
      <header><h2>{title}</h2><span className="row" style={{ gap: 0 }}>{extra}<button type="button" className="icon" title={isShut(name) ? 'Open' : 'Fold'} aria-expanded={!isShut(name)} aria-label={`${isShut(name) ? 'Open' : 'Fold'} ${title}`} onClick={() => setShut((s) => (isShut(name) ? s.filter((x) => x !== name) : [...s, name]))}>{isShut(name) ? <ChevronsUpDown size={16} /> : <ChevronsDownUp size={16} />}</button></span></header>
      {!isShut(name) && body}
    </section>
  )
  const cols = [isShut('steps') ? '48px' : '230px', isShut('shot') ? '48px' : 'minmax(0, 1fr)', isShut('detail') ? '48px' : isShut('shot') ? 'minmax(0, 1fr)' : '330px'].join(' ')
  return (
    <>
      {roles.length > 0 && <label className="row"><span className="quiet">View as</span>
        <select value={role} onChange={(e) => go({ role: e.target.value || undefined })}><option value="">Everyone</option>{roles.map((r) => <option key={r}>{r}</option>)}</select>
        {role && <span className="quiet small">Faded = not allowed.</span>}
      </label>}
      <div className="flow" style={{ '--cols': cols } as React.CSSProperties}>
        {panel('steps', 'Steps', <div>
          <ol className="steps">{steps.map((s) => (
            <li key={s.id}>
              <button type="button" aria-label={`${s.seq}. ${s.name}${s.switched ? `, in ${s.app}` : ''}`} aria-current={s.id === step.id ? 'step' : undefined} className={stepBlocked(s) ? 'dim' : undefined} onClick={() => go({ step: String(s.id), marker: undefined, node: undefined })}>
                <span className="num">{s.seq}</span><span>{s.name}</span>{s.switched && <span className="tag">{s.app}</span>}
              </button>
              {s.branches.map((b) => {
                const to = steps.find((x) => x.id === b.toStepId)
                return <div key={b.id} className="branch"><span className="quiet">If {b.conditionText}:</span> {to && to.id !== s.id ? <button type="button" className="link" onClick={() => go({ step: String(to.id), marker: undefined, node: undefined })}>go to step {to.seq}</button> : null}{to && to.id !== s.id && b.resultText && ', '}{b.resultText ?? (to ? (to.id === s.id ? 'stay here' : '') : 'end')}</div>
              })}
            </li>
          ))}</ol>
        </div>, 'side')}
        {panel('shot', 'Screenshot', <div>
          <p className="row between small"><span><Link href={`/screens/${step.screenId}?flow=${flowId}`}>{step.screenName}</Link> <code className="quiet">{step.route}</code></span>{step.canEdit && <Link className="btn" href={`/screens/${step.screenId}?edit=1&flow=${flowId}`}><Pencil size={14} />Edit page</Link>}</p>
          {step.version ? <><Shot versionId={step.version.id} width={step.version.width} height={step.version.height} alt={`Screenshot ${step.screenName}`} marks={marks} selected={marker?.id} onSelect={selectMarker} /><MarkList marks={marks} selected={marker?.id} onSelect={selectMarker} /></>
            : <p className="msg">No screenshot yet.</p>}
        </div>, 'side')}
        {panel('detail', node ? 'Details' : marker ? `Details: ${marker.label}` : 'Details', <div aria-live="polite">
          {node ? <><NodeDetail n={node} /><p style={{ margin: '.75rem 0 0' }}><button type="button" onClick={() => go({ node: undefined })}>{marker ? `Back to ${marker.label}` : 'Close'}</button></p></>
            : marker ? <MarkerDetail m={views[marker.id]} traces={Object.fromEntries(Object.entries(traces).map(([k, t]) => [k, t.root]))} />
            : <p className="quiet">Click a number on the screenshot.</p>}
          <p className="quiet small" style={{ margin: '1rem 0 0' }}>{checked}</p>
        </div>, 'side')}
        {panel('trace', 'Behind the scenes', items.length ? <TraceView items={items} selected={nodeId} onSelect={(id) => {
          const m = id.match(/^m(\d+)\.\d+$/)
          if (m) selectMarker(Number(m[1])); else go({ step: String(step.id), node: id })
        }} /> : <div><p className="quiet">No APIs linked to this page yet.</p></div>, `wide${full && !isShut('trace') ? ' full' : ''}`, !isShut('trace') && <button type="button" className="icon" aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'} onClick={() => setFull((f) => !f)}>{full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>)}
      </div>
    </>
  )
}

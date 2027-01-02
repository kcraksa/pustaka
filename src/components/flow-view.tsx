'use client'
import { Maximize2, Minimize2, Pencil } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { Trace, TraceNode } from '@/modules/graph'
import { ApiBlock } from './api-block'
import { MarkerDetail, type MarkerView } from './marker-detail'
import { ScreenStates, type ScreenStateView } from './screen-states'
import { Shot, type Mark } from './shot'
import { flatten, KIND, NodeDetail, STOP, TONE, TraceView, type TraceItem } from './trace-view'

export type StepView = {
  id: number; seq: number; name: string; screenId: number; canEdit: boolean; screenName: string; route: string; app: string; switched: boolean
  version: { id: number; width: number; height: number } | null
  marks: Mark[]
  states: ScreenStateView[]
  branches: { id: number; conditionText: string; resultText: string | null; toStepId: number | null }[]
}
export type FlowViewProps = { flowId: number; steps: StepView[]; views: Record<number, MarkerView>; traces: Record<number, Trace>; roles: string[]; flowNo: string[] }

/** Jejak sebagai urutan kalimat: label jenis di kiri, apa yang terjadi di kanan. */
function Happens({ n, behind }: { n: TraceNode; behind?: boolean }) {
  const text = n.kind === 'rule' || n.kind === 'consumer' ? n.title : n.description || n.title
  return (
    <li>
      <span className="kind" data-tone={TONE[n.kind]}>{KIND[n.kind]}</span>
      <div>
        {text}{n.behind && !behind && <span className="quiet"> (in the background)</span>}
        {n.onFailure && <div className="fail">If it fails: {n.onFailure}</div>}
        {n.stop && <div className="quiet">{STOP[n.stop]}</div>}
        {n.children.length > 0 && <ol>{n.children.map((c) => <Happens key={c.key} n={c} behind={n.behind} />)}</ol>}
      </div>
    </li>
  )
}

export function FlowView({ flowId, steps, views, traces, roles, flowNo }: FlowViewProps) {
  const q = useSearchParams()
  const [full, setFull] = useState(false)
  // Pilihan hidup di alamat halaman, jadi tautannya bisa dibagikan saat diskusi.
  const go = (next: Record<string, string | undefined>) => {
    const p = new URLSearchParams(q)
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k)
    window.history.replaceState(null, '', `?${p}`)
  }
  const all = q.get('view') === 'all'
  const step = steps.find((s) => s.id === Number(q.get('step'))) ?? steps[0]
  const markerId = Number(q.get('marker')) || undefined
  useEffect(() => { if (markerId) document.getElementById(`el-${step?.id}-${markerId}`)?.scrollIntoView({ block: 'nearest' }) }, [step?.id, markerId])
  if (!step) return <p className="msg">No steps yet. Click Edit flow to add them.</p>
  const role = q.get('role') ?? ''
  const blocked = (id: number) => !!role && (flowNo.includes(role) || views[id].no.includes(role))
  const stepBlocked = (s: StepView) => !!role && (flowNo.includes(role) || (s.marks.length > 0 && s.marks.every((m) => blocked(m.id))))
  const show = (s: StepView) => { window.scrollTo(0, 0); go({ view: undefined, step: String(s.id), marker: undefined, node: undefined }) }
  const pick = (s: StepView, id?: number) => go({ step: String(s.id), marker: id ? String(id) : undefined, node: undefined })

  const nodeId = q.get('node') ?? undefined
  const diagram = q.get('diagram') === '1' || !!nodeId
  const items: TraceItem[] = step.marks.flatMap((m) => views[m.id].usages.filter((u) => traces[u.endpointId]).map((u, i) => ({
    id: `m${m.id}.${i}`, from: { title: `${m.n}. ${m.label}`, sub: step.screenName }, lit: m.id === markerId, trace: traces[u.endpointId],
  })))
  const node = nodeId ? flatten(items).byKey.get(nodeId) : undefined

  const card = (s: StepView) => {
    const list = s.marks.map((m) => ({ ...m, dim: blocked(m.id) }))
    const selected = s.id === step.id ? list.find((m) => m.id === markerId) : undefined
    return (
      <section key={s.id} className="read" aria-label={`Step ${s.seq}`}>
        <div className="row between">
          <div className="row"><h2 style={{ margin: 0 }}>{s.seq}. {s.name}</h2>{s.switched && <span className="tag">{s.app}</span>}<Link href={`/screens/${s.screenId}?flow=${flowId}`}><code>{s.route}</code></Link></div>
          {s.canEdit && <Link className="btn" href={`/screens/${s.screenId}?edit=1&flow=${flowId}`}><Pencil size={14} />Edit page</Link>}
        </div>
        {s.branches.map((b) => {
          const to = steps.find((x) => x.id === b.toStepId)
          return <p key={b.id} className="msg info" style={{ margin: 0 }}>If {b.conditionText}: {to && to.id !== s.id && <button type="button" className="link" onClick={() => show(to)}>go to step {to.seq}</button>}{to && to.id !== s.id && b.resultText && ', '}{b.resultText ?? (to ? (to.id === s.id ? 'stay here' : '') : 'end')}</p>
        })}
        <div className="read-body">
          <div className="read-shot">
            {s.version ? <ScreenStates states={s.states} screenName={s.screenName}><Shot versionId={s.version.id} width={s.version.width} height={s.version.height} alt={`Screenshot ${s.screenName}`} marks={list} selected={selected?.id} onSelect={(id) => pick(s, id)} /></ScreenStates> : <p className="msg">No screenshot yet.</p>}
            {list.length > 1 && <div className="toc"><h3>On this page</h3><ol>{list.map((m) => <li key={m.id}><button type="button" aria-current={m.id === selected?.id ? 'true' : undefined} onClick={() => pick(s, m.id)}><span className="num">{m.n}</span>{m.label}</button></li>)}</ol></div>}
          </div>
          {list.length ? <ul className="elements">{list.map((m) => {
            const v = views[m.id], on = m.id === selected?.id
            return (
              <li key={m.id} id={`el-${s.id}-${m.id}`} className={on ? 'on' : undefined}>
                <h3><button type="button" aria-pressed={on} title="Show on the screenshot" onClick={() => pick(s, on ? undefined : m.id)}><span className="num">{m.n}</span>{m.label}</button>{m.dim && <span className="tag warn">Not allowed</span>}</h3>
                {v.description && <p>{v.description}</p>}
                {v.field?.validationText && <p className="rule-box"><strong>Validation:</strong> {v.field.validationText}</p>}
                {!v.noRoles && v.yes.length + v.no.length > 0 && <p><strong>Who:</strong> {v.yes.join(', ') || 'Unknown'}{v.no.length > 0 && <span className="quiet"> · Not allowed: {v.no.join(', ')}</span>}</p>}
                {v.usages.map((u, i) => {
                  const after = traces[u.endpointId]?.root.children ?? []
                  return (
                    <div key={i} className="stack">
                      <ApiBlock u={u} />
                      {after.length > 0 && <div><h4>What happens</h4><ol className="happens">{after.map((c) => <Happens key={c.key} n={c} />)}</ol></div>}
                      {u.errors.length > 0 && <div><h4>Error messages</h4><ul className="errors">{u.errors.map((e, n) => <li key={n}><code>{e.httpStatus}</code><span>{e.userSees ?? e.meaning}</span></li>)}</ul></div>}
                    </div>
                  )
                })}
                <details><summary>Technical details</summary><div style={{ paddingTop: '.75rem' }}><MarkerDetail m={v} traces={Object.fromEntries(Object.entries(traces).map(([k, t]) => [k, t.root]))} /></div></details>
              </li>
            )
          })}</ul> : <p className="quiet">No markers on this page.</p>}
        </div>
      </section>
    )
  }

  const at = steps.indexOf(step)
  return (
    <>
      <nav className="stepper" aria-label="Steps">
        <div className="row">
          {steps.map((s) => <button key={s.id} type="button" aria-current={!all && s.id === step.id ? 'step' : undefined} onClick={() => show(s)}><span className="num">{s.seq}.</span>{s.name}{s.switched && <span className="tag">{s.app}</span>}{stepBlocked(s) && <span className="tag warn">No access</span>}</button>)}
          <button type="button" aria-current={all ? 'page' : undefined} onClick={() => { window.scrollTo(0, 0); go({ view: 'all', marker: undefined, node: undefined }) }}>End to end</button>
        </div>
        {roles.length > 0 && <label className="row"><span className="quiet">View as</span>
          <select value={role} onChange={(e) => go({ role: e.target.value || undefined })}><option value="">Everyone</option>{roles.map((r) => <option key={r}>{r}</option>)}</select>
        </label>}
      </nav>
      {all ? steps.map(card) : <>
        {card(step)}
        <div className="row between">
          <span>{at > 0 && <button type="button" onClick={() => show(steps[at - 1])}>← {steps[at - 1].name}</button>}</span>
          {items.length > 0 && <button type="button" aria-expanded={diagram} onClick={() => go({ diagram: diagram ? undefined : '1', node: undefined })}>{diagram ? 'Hide diagram' : 'Show diagram'}</button>}
          <span>{at < steps.length - 1 && <button type="button" className="primary" onClick={() => show(steps[at + 1])}>{steps[at + 1].name} →</button>}</span>
        </div>
        {diagram && items.length > 0 && <section className={`panel${full ? ' full' : ''}`} aria-label="Behind the scenes">
          <header><h2>Behind the scenes</h2><button type="button" className="icon" aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'} onClick={() => setFull((f) => !f)}>{full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button></header>
          {node && <div><h3>Details</h3><NodeDetail n={node} /></div>}
          <TraceView items={items} selected={nodeId} onSelect={(id) => {
            const m = id.match(/^m(\d+)\.\d+$/)
            if (m) pick(step, Number(m[1])); else go({ step: String(step.id), node: id })
          }} />
        </section>}
      </>}
    </>
  )
}

'use client'
import { ArrowDown, ArrowUp, ExternalLink, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { fieldsOf, type Field } from '@/modules/kinds'
import { type Option, options, send } from './api'
import { FieldInput, Picker, RoleInputs, type RoleAccess } from './form'
import { Problem, useAction } from './ui'

type Step = { key: string; screenId: number | null; label: string | null; markerIds: number[] }
type Branch = { from: string; conditionText: string; to: string | null; resultText: string | null }
export type FlowDraft = { id: number; version: number; appId: number; data: Record<string, unknown>; roles: RoleAccess[]; steps: Step[]; branches: Branch[] }

function StepMarkers({ screenId, value, onChange }: { screenId: number; value: number[]; onChange: (ids: number[]) => void }) {
  const [list, setList] = useState<Option[]>()
  useEffect(() => { void options('markers', `screenId=${screenId}`).then(setList, () => setList([])) }, [screenId])
  if (!list?.length) return null
  return (
    <div className="f"><span>Buttons and fields used here <span className="quiet small">(none selected = all)</span></span>
      <div className="row">{list.map((m) => <label key={m.id} className="row small"><input type="checkbox" checked={value.includes(m.id)} onChange={(e) => onChange(e.target.checked ? [...value, m.id] : value.filter((x) => x !== m.id))} />{m.label}</label>)}</div>
    </div>
  )
}

export function FlowEditor({ draft, roles, doneHref = `/flows/${draft.id}`, cancelHref = `/flows/${draft.id}` }: { draft: FlowDraft; roles: { id: number; name: string }[]; doneHref?: string; cancelHref?: string }) {
  const router = useRouter()
  const [d, setD] = useState(draft)
  const [n, setN] = useState(1)
  const { run, error, busy } = useAction()
  const setStep = (key: string, patch: Partial<Step>) => setD((x) => ({ ...x, steps: x.steps.map((s) => (s.key === key ? { ...s, ...patch } : s)) }))
  const setBranch = (i: number, patch: Partial<Branch>) => setD((x) => ({ ...x, branches: x.branches.map((b, k) => (k === i ? { ...b, ...patch } : b)) }))
  const move = (i: number, by: number) => setD((x) => { const s = [...x.steps]; const [it] = s.splice(i, 1); s.splice(i + by, 0, it); return { ...x, steps: s } })
  const removeStep = (key: string) => setD((x) => ({ ...x, steps: x.steps.filter((s) => s.key !== key), branches: x.branches.filter((b) => b.from !== key).map((b) => (b.to === key ? { ...b, to: null } : b)) }))
  const fields = fieldsOf('flows').filter((f) => !f.fixed)
  const input = (f: Field) => <FieldInput key={f.name} f={f} value={d.data[f.name]} filter={f.ref === 'modules' ? `appId=${d.appId}` : undefined} onChange={(v) => setD((x) => ({ ...x, data: { ...x.data, [f.name]: v } }))} />
  return (
    <form className="stack editor" onSubmit={(e) => {
      e.preventDefault()
      void run(() => send('PATCH', `/api/flows/${d.id}`, { version: d.version, ...d.data, roles: d.roles, steps: d.steps, branches: d.branches }), () => router.push(doneHref))
    }}>
      <div className="card">{fields.filter((f) => f.required).map(input)}</div>
      <section className="card stack"><h2 style={{ margin: 0 }}>Steps</h2>
        {!d.steps.length && <p className="quiet" style={{ margin: 0 }}>Add the pages a user goes through, in order.</p>}
        {d.steps.map((s, i) => (
          <div key={s.key} className="step" role="group" aria-label={`Step ${i + 1}`}>
            <span className="num" aria-hidden>{i + 1}</span>
            <div className="stack" style={{ gap: '.55rem' }}>
              <div className="step-top"><Picker kind="screens" label={`Page for step ${i + 1}`} required value={s.screenId} initial={{ appId: d.appId }} onChange={(id) => setStep(s.key, { screenId: id, markerIds: [] })} />
                <button type="button" className="icon" disabled={i === 0} title="Move up" aria-label={`Move step ${i + 1} up`} onClick={() => move(i, -1)}><ArrowUp size={17} /></button>
                <button type="button" className="icon" disabled={i === d.steps.length - 1} title="Move down" aria-label={`Move step ${i + 1} down`} onClick={() => move(i, 1)}><ArrowDown size={17} /></button>
                <button type="button" className="icon danger" title="Remove" aria-label={`Remove step ${i + 1}`} onClick={() => removeStep(s.key)}><Trash2 size={17} /></button></div>
              {d.branches.map((b, bi) => b.from === s.key && (
                <div key={bi} className="row" role="group" aria-label={`What if, step ${i + 1}`}><span className="quiet">If</span>
                  <input style={{ flex: '2 1 160px' }} aria-label="What happens" required maxLength={500} placeholder="e.g. out of stock" value={b.conditionText} onChange={(e) => setBranch(bi, { conditionText: e.target.value })} />
                  <select aria-label="Go to" value={b.to ?? ''} onChange={(e) => setBranch(bi, { to: e.target.value || null })}><option value="">end the flow</option>{d.steps.map((t, k) => <option key={t.key} value={t.key}>{t.key === s.key ? 'stay on this step' : `go to step ${k + 1}`}</option>)}</select>
                  <input style={{ flex: '2 1 160px' }} aria-label="Result" maxLength={500} placeholder="Result (optional)" value={b.resultText ?? ''} onChange={(e) => setBranch(bi, { resultText: e.target.value })} />
                  <button type="button" className="icon danger" title="Remove" aria-label="Remove what-if" onClick={() => setD((x) => ({ ...x, branches: x.branches.filter((_, k) => k !== bi) }))}><Trash2 size={17} /></button>
                </div>
              ))}
              <div className="row small step-more">
                <button type="button" className="link" onClick={() => setD((x) => ({ ...x, branches: [...x.branches, { from: s.key, conditionText: '', to: null, resultText: '' }] }))}>Add what-if</button>
                {s.screenId && <Link href={`/screens/${s.screenId}?edit=1`} target="_blank">Edit page <ExternalLink size={12} aria-label="(new tab)" /></Link>}
                {s.screenId && <details><summary>Options</summary><div className="stack">
                  <label className="f"><span>Step name <span className="quiet small">(optional)</span></span><input maxLength={200} placeholder="Same as the page name" value={s.label ?? ''} onChange={(e) => setStep(s.key, { label: e.target.value })} /></label>
                  <StepMarkers screenId={s.screenId} value={s.markerIds} onChange={(markerIds) => setStep(s.key, { markerIds })} />
                </div></details>}
              </div>
            </div>
          </div>
        ))}
        <div><button type="button" onClick={() => { setD((x) => ({ ...x, steps: [...x.steps, { key: `baru-${n}`, screenId: null, label: null, markerIds: [] }] })); setN(n + 1) }}><Plus size={16} />Add step</button></div>
      </section>
      <details className="card"><summary>More details <span className="quiet">(optional)</span></summary>
        <div className="stack" style={{ marginTop: '1rem' }}>{fields.filter((f) => !f.required).map(input)}
          <fieldset><legend>Who can do this</legend><RoleInputs appId={d.appId} roles={roles} value={d.roles} onChange={(r) => setD((x) => ({ ...x, roles: r }))} /></fieldset></div>
      </details>
      <div className="savebar"><Problem error={error} /><div className="row"><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save flow'}</button><Link className="btn" href={cancelHref}>Cancel</Link></div></div>
    </form>
  )
}

'use client'
import { useEffect, useState } from 'react'
import { STEP_TYPES, type TraceStepInput } from '@/modules/kinds'
import { type Option, options, send } from './api'
import { Picker } from './form'
import { Problem, useAction } from './ui'

type Row = TraceStepInput & { key: string }
const HINT: Record<TraceStepInput['type'], string> = { rule: '', call: 'e.g. Check stock in the warehouse', read: 'e.g. Read the unit', write: 'e.g. Save the order', publish: 'e.g. Tell others the order was created', external: 'System name and purpose' }

function Columns({ tableId, value, onChange }: { tableId: number; value: number[]; onChange: (v: number[]) => void }) {
  const [list, setList] = useState<Option[]>([])
  const [round, setRound] = useState(0)
  useEffect(() => { void options('columns', `tableId=${tableId}`).then(setList, () => setList([])) }, [tableId, round])
  return (
    <div className="stack" style={{ gap: '.4rem' }}>
      <span className="small quiet">Columns used (leave empty if not sure)</span>
      {list.length > 0 && <div className="row">{list.map((c) => <label key={c.id} className="row small"><input type="checkbox" checked={value.includes(c.id)} onChange={(e) => onChange(e.target.checked ? [...value, c.id] : value.filter((x) => x !== c.id))} /><code>{c.name}</code></label>)}</div>}
      <Picker kind="columns" label="Add column" filter={`tableId=${tableId}`} value={null} onChange={(id) => { if (id && !value.includes(id)) onChange([...value, id]); setRound(round + 1) }} />
    </div>
  )
}

/** Aturan disimpan sebagai "If …, then …"; data lama memakai "Kalau …, maka …". */
function RuleInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const m = value.match(/^(?:kalau|if)\s+(.+?),?\s+(?:maka|then)\s+(.+)$/is)
  const [p, setP] = useState([m?.[1] ?? value, m?.[2] ?? ''])
  const put = (i: number, v: string) => { const next = p.map((x, k) => (k === i ? v : x)); setP(next); onChange(`If ${next[0].trim()}, then ${next[1].trim()}`) }
  return <div className="row" style={{ alignItems: 'end' }}>{(['If', 'Then'] as const).map((t, i) => <label key={t} className="f" style={{ flex: '1 1 200px' }}><span>{t}</span><input required maxLength={240} value={p[i]} onChange={(e) => put(i, e.target.value)} placeholder={['the discount is over 10%', 'the order needs approval'][i]} /></label>)}</div>
}

export function TraceEditor({ url, version, steps }: { url: string; version: number; steps: TraceStepInput[] }) {
  const [open, setOpen] = useState(false)
  if (!open) return <button type="button" onClick={() => setOpen(true)}>{steps.length ? 'Edit steps' : 'Add steps'}</button>
  return <TraceForm url={url} version={version} steps={steps} onClose={() => setOpen(false)} />
}

function TraceForm({ url, version, steps, onClose }: { url: string; version: number; steps: TraceStepInput[]; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => steps.map((s) => ({ ...s, key: String(s.id) })))
  const [n, setN] = useState(1)
  const { run, error, busy } = useAction()
  const set = (key: string, p: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...p } : x)))
  const move = (i: number, by: number) => setRows((r) => { const s = [...r]; const [it] = s.splice(i, 1); s.splice(i + by, 0, it); return s })
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(() => send('PUT', url, { version, steps: rows.map(({ key, ...s }) => s) }), onClose) }}>
      {rows.map((s, i) => (
        <div key={s.key} className="card stack" role="group" aria-label={`Step ${i + 1}`}>
          <div className="row between">
            <label className="row"><strong>{i + 1}.</strong><select aria-label={`Type of step ${i + 1}`} value={s.type} onChange={(e) => set(s.key, { type: e.target.value as Row['type'], columnIds: [] })}>{Object.entries(STEP_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <span className="row"><button type="button" disabled={!i} aria-label={`Move step ${i + 1} up`} onClick={() => move(i, -1)}>Up</button><button type="button" disabled={i === rows.length - 1} aria-label={`Move step ${i + 1} down`} onClick={() => move(i, 1)}>Down</button><button type="button" className="danger" onClick={() => setRows((r) => r.filter((x) => x.key !== s.key))}>Remove</button></span>
          </div>
          {s.type === 'call' && <div className="f"><span>API</span><Picker kind="endpoints" label="API to call" required value={s.targetEndpointId ?? null} onChange={(id) => set(s.key, { targetEndpointId: id })} /></div>}
          {(s.type === 'read' || s.type === 'write') && <><div className="f"><span>Table</span><Picker kind="tables" label="Table" required value={s.targetTableId ?? null} onChange={(id) => set(s.key, { targetTableId: id, columnIds: [] })} /></div>{s.targetTableId && <Columns tableId={s.targetTableId} value={s.columnIds} onChange={(columnIds) => set(s.key, { columnIds })} />}</>}
          {s.type === 'publish' && <div className="f"><span>Event</span><Picker kind="events" label="Event" required value={s.targetEventId ?? null} onChange={(id) => set(s.key, { targetEventId: id })} /></div>}
          {s.type === 'rule' ? <RuleInput value={s.description} onChange={(description) => set(s.key, { description })} /> : <label className="f"><span>Description</span><input required maxLength={500} placeholder={HINT[s.type]} value={s.description} onChange={(e) => set(s.key, { description: e.target.value })} /></label>}
          {s.type !== 'rule' && <label className="f"><span>If it fails</span><textarea maxLength={500} placeholder="What the user sees, and what happens to the data" value={s.onFailure ?? ''} onChange={(e) => set(s.key, { onFailure: e.target.value })} /></label>}
          {(s.type === 'call' || s.type === 'external') && <label className="row"><input type="checkbox" checked={s.isAsync} onChange={(e) => set(s.key, { isAsync: e.target.checked })} />Runs in the background</label>}
        </div>
      ))}
      <div><button type="button" onClick={() => { setRows((r) => [...r, { key: `baru-${n}`, type: 'rule', description: '', columnIds: [], isAsync: false, onFailure: '' }]); setN(n + 1) }}>Add step</button></div>
      <Problem error={error} />
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save steps'}</button><button type="button" onClick={onClose}>Cancel</button></div>
    </form>
  )
}

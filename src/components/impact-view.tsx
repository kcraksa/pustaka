'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { ImpactDiff, ImpactResult, ImpactRow } from '@/modules/impact'
import { IMPACT_ENTITIES, type ImpactEntity, type Kind } from '@/modules/kinds'
import { send } from './api'
import { Picker } from './form'
import { Problem, useAction } from './ui'

const KIND_OF: Partial<Record<ImpactEntity, Kind>> = { endpoint: 'endpoints', table: 'tables', column: 'columns', event: 'events', marker: 'markers', service: 'services' }
const CHANGES = ['Change content', 'Change a rule', 'Rename', 'Delete', 'Add']
const GROUPS = { flows: 'Flow', screens: 'Page', apis: 'API', roles: 'Role', teams: 'Owner team' } as const
type Item = { entity: ImpactEntity; entityId: number | null; changeType: string; note: string }

const loadRules = async () => (await send<{ key: string; type: string; text: string; where: string }[]>('GET', '/api/rules')).filter((r) => r.type === 'Rule').map((r) => ({ id: Number(r.key.slice(5)), display: `${r.text} · ${r.where}` }))

export function ImpactForm({ initial }: { initial: Item[] }) {
  const router = useRouter()
  const blank: Item = { entity: 'column', entityId: null, changeType: CHANGES[0], note: '' }
  const [items, setItems] = useState<Item[]>(initial.length ? initial : [blank])
  const [result, setResult] = useState<ImpactResult>()
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const calc = useAction(), save = useAction()
  const set = (i: number, p: Partial<Item>) => { setItems((l) => l.map((x, n) => (n === i ? { ...x, ...p } : x))); setResult(undefined) }
  return (
    <>
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); void calc.run(() => send<ImpactResult>('POST', '/api/impact', { items }), setResult) }}>
        <h2 style={{ margin: 0 }}>1. What will you change?</h2>
        {items.map((x, i) => (
          <div key={i} className="row" role="group" aria-label={`Change ${i + 1}`} style={{ alignItems: 'end' }}>
            <label className="f"><span>Type</span><select aria-label="Type" value={x.entity} onChange={(e) => set(i, { entity: e.target.value as ImpactEntity, entityId: null })}>{Object.entries(IMPACT_ENTITIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <div className="f" style={{ flex: '3 1 260px' }}><span>Which one</span><Picker key={x.entity} kind={KIND_OF[x.entity]} load={x.entity === 'rule' ? loadRules : undefined} label={IMPACT_ENTITIES[x.entity]} required value={x.entityId} onChange={(entityId) => set(i, { entityId })} /></div>
            <label className="f"><span>Change</span><select aria-label="Kind of change" value={x.changeType} onChange={(e) => set(i, { changeType: e.target.value })}>{CHANGES.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="f" style={{ flex: '2 1 180px' }}><span>Note <span className="quiet small">(optional)</span></span><input aria-label="Note" maxLength={500} value={x.note} onChange={(e) => set(i, { note: e.target.value })} /></label>
            {items.length > 1 && <button type="button" className="danger" onClick={() => { setItems((l) => l.filter((_, n) => n !== i)); setResult(undefined) }}>Remove</button>}
          </div>
        ))}
        <div className="row"><button type="button" onClick={() => { setItems((l) => [...l, blank]); setResult(undefined) }}>Add another</button><button className="primary" disabled={calc.busy}>{calc.busy ? 'Checking…' : 'Check impact'}</button></div>
        <Problem error={calc.error} />

      </form>
      {result && <><h2 style={{ margin: 0 }}>2. Result (all apps)</h2><ImpactResultView result={result} /></>}
      {result && <form className="card stack" onSubmit={(e) => { e.preventDefault(); void save.run(() => send('POST', '/api/analyses', { title, note, items }), (r) => router.push(`/impact/${r.id}`)) }}>
        <h2 style={{ margin: 0 }}>3. Save and share</h2>
        <label className="f"><span>Title</span><input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Lower the approval limit" /></label>
        <label className="f"><span>Note <span className="quiet small">(optional)</span></span><textarea value={note} maxLength={10000} onChange={(e) => setNote(e.target.value)} /></label>
        <Problem error={save.error} />
        <div><button className="primary" disabled={save.busy}>Save result</button></div>
      </form>}
    </>
  )
}

export function ImpactResultView({ result, diff }: { result: ImpactResult; diff?: ImpactDiff }) {
  const [group, setGroup] = useState<keyof typeof GROUPS | ''>('')
  const added = new Set(diff?.added.map((r) => r.key)), changed = new Set(diff?.changed)
  const s = result.summary
  const rows: (ImpactRow & { gone?: boolean })[] = [...result.rows, ...(diff?.removed ?? []).map((r) => ({ ...r, gone: true }))]
  const groups = new Map<string, typeof rows>()
  for (const r of rows) for (const g of group ? (r[group].length ? r[group] : [`No ${GROUPS[group]}`]) : ['']) groups.set(g, [...(groups.get(g) ?? []), r])
  const stat = (n: number, unit: string, sub: string) => <div className="card"><strong>{n} {unit}</strong><span className="quiet small">{sub}</span></div>
  return (
    <section className="stack" aria-label="Impact result">
      <div className="stats">
        {stat(s.flows.length, s.flows.length === 1 ? 'flow' : 'flows', `${s.screens.length} pages, ${s.apps.length} apps`)}
        {stat(s.apis.length, s.apis.length === 1 ? 'API' : 'APIs', `${s.services.length} services`)}
        {s.roles.length > 0 && stat(s.roles.length, s.roles.length === 1 ? 'role' : 'roles', s.roles.join(', '))}
        {stat(s.teams.length, s.teams.length === 1 ? 'team' : 'teams', s.teams.join(', ') || 'Unknown')}
      </div>
      <div className="card">
        <div className="row between"><h2 style={{ margin: 0 }}>Affected</h2><label className="row small"><span>Group by</span><select value={group} onChange={(e) => setGroup(e.target.value as 'flows')}><option value="">None</option>{Object.entries(GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
        {!rows.length && <p style={{ margin: '.75rem 0 0' }}>Nothing found. That does not mean it is safe, so check the code and logs too.</p>}
        {[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([name, list]) => (
          <div key={name} className="scroll">
            {name && <h3 style={{ margin: '1rem 0 0' }}>{name}</h3>}
            <table><thead><tr><th>What</th><th>Impact</th><th>Why</th></tr></thead><tbody>
              {list.map((r) => <tr key={r.key + (r.gone ? 'x' : '')} style={r.gone ? { textDecoration: 'line-through' } : undefined}>
                <td><Link href={r.href}>{r.label}</Link><br /><span className="quiet small">{r.kind}</span> <code>{r.tech}</code></td>
                <td><span className="nowrap">{r.direct ? 'Direct' : 'Indirect'}</span>{r.maybe && <><br /><span className="tag warn">Maybe</span></>}{r.gone && <><br /><span className="tag">No longer affected</span></>}{added.has(r.key) && <><br /><span className="tag ok">New</span></>}{changed.has(r.key) && <><br /><span className="tag warn">Changed</span></>}</td>
                <td><ol className="path small">{r.path.slice(r.path.length > 1 ? 1 : 0).map((p, i) => <li key={i}>{p}</li>)}</ol></td>
              </tr>)}
            </tbody></table>
          </div>
        ))}
      </div>
      <p className="small quiet">{result.coverage.checked} of {result.coverage.total} pages checked. Pages not added yet are not counted.</p>
    </section>
  )
}

export function SavedImpact({ id, result, stale }: { id: number; result: ImpactResult; stale: boolean }) {
  const [now, setNow] = useState<{ result: ImpactResult; diff: ImpactDiff; gone: string[] }>()
  const { run, error, busy } = useAction()
  const n = now && now.diff.added.length + now.diff.removed.length + now.diff.changed.length
  return (
    <>
      {!now && <div className={stale ? 'msg row between' : 'row'}>{stale && <span>The data has changed since this was saved.</span>}<button type="button" disabled={busy} onClick={() => run(() => send('POST', `/api/analyses/${id}/recalculate`), setNow)}>{busy ? 'Checking…' : 'Check again'}</button></div>}
      <Problem error={error} />
      {now && <div className={`msg${n ? '' : ' ok'} row between`}><span>{n ? `Since it was saved: ${now.diff.added.length} new, ${now.diff.removed.length} no longer affected, ${now.diff.changed.length} changed.` : 'Nothing changed.'}{now.gone.length > 0 && ` Archived: ${now.gone.join(', ')}.`}</span><button type="button" onClick={() => setNow(undefined)}>See the old result</button></div>}
      <ImpactResultView result={now?.result ?? result} diff={now?.diff} />
    </>
  )
}

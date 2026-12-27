'use client'
import { useState } from 'react'
import type { ImportPreview } from '@/modules/openapi'
import { send } from './api'
import { Picker } from './form'
import { Dialog, Problem, useAction } from './ui'

export function ImportOpenApi() {
  const [open, setOpen] = useState(false)
  const [serviceId, setServiceId] = useState<number | null>(null)
  const [text, setText] = useState('')
  const [plan, setPlan] = useState<ImportPreview>()
  const [keys, setKeys] = useState<Set<string>>(new Set())
  const [done, setDone] = useState('')
  const { run, error, busy } = useAction()
  const reset = () => { setPlan(undefined); setText(''); setDone('') }
  const group = (title: string, note: string, list: { key: string; name: string; extra?: string }[]) => list.length > 0 && (
    <fieldset><legend>{title} ({list.length})</legend>{note && <p className="small quiet" style={{ margin: 0 }}>{note}</p>}
      <label className="row small"><input type="checkbox" checked={list.every((x) => keys.has(x.key))} onChange={(e) => setKeys((k) => { const n = new Set(k); list.forEach((x) => (e.target.checked ? n.add(x.key) : n.delete(x.key))); return n })} />Select all</label>
      {list.map((x) => <label key={x.key} className="row small" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><input type="checkbox" checked={keys.has(x.key)} onChange={(e) => setKeys((k) => { const n = new Set(k); if (e.target.checked) n.add(x.key); else n.delete(x.key); return n })} /><span><code>{x.key.split(' ')[0]} {x.name}</code> {x.extra && <span className="quiet">{x.extra}</span>}</span></label>)}
    </fieldset>
  )
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Import OpenAPI</button>
      {open && <Dialog title="Import OpenAPI" onClose={() => { setOpen(false); reset() }}>
        {done ? <div className="stack"><p className="msg ok">{done}</p><button onClick={reset}>Import another file</button></div>
          : !plan ? <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(() => send<ImportPreview>('POST', '/api/imports/openapi/preview', { serviceId, text }), (p) => { setPlan(p); setKeys(new Set([...p.added, ...p.changed.filter((c) => !c.archived)].map((x) => x.key))) }) }}>
            <div className="f"><span>Service</span><Picker kind="services" label="Service" required value={serviceId} onChange={setServiceId} /></div>
            <label className="f"><span>File</span><input type="file" required accept=".json,.yaml,.yml" onChange={async (e) => setText((await e.target.files?.[0]?.text()) ?? '')} /><small>OpenAPI or Swagger, JSON or YAML.</small></label>
            <Problem error={error} />
            <button className="primary" disabled={busy || !text}>{busy ? 'Reading…' : 'Preview'}</button>
          </form>
          : <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(() => send('POST', '/api/imports/openapi/apply', { serviceId, text, keys: [...keys] }), (r) => setDone(`${r.added} APIs added, ${r.changed} updated, ${r.flagged} marked as not in the file.`)) }}>
            {plan.same > 0 && <p className="quiet">{plan.same} APIs are already up to date.</p>}
            {group('New', '', plan.added.map((x) => ({ key: x.key, name: x.path, extra: x.label })))}
            {group('Changed', 'Flows that use these will need a recheck.', plan.changed.map((x) => ({ key: x.key, name: x.path, extra: x.fields.join(', ') })))}
            {group('Not in the file', 'Marked only, not deleted.', plan.missing.map((x) => ({ key: x.key, name: x.path, extra: x.flagged ? 'already marked' : x.label })))}
            {!plan.added.length && !plan.changed.length && !plan.missing.length && <p>Nothing to change.</p>}
            <Problem error={error} />
            <div className="row"><button className="primary" disabled={busy || !keys.size}>{busy ? 'Saving…' : `Save ${keys.size} selected`}</button><button type="button" onClick={reset}>Change file</button></div>
          </form>}
      </Dialog>}
    </>
  )
}

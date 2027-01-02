'use client'
import { useState } from 'react'
import { send } from './api'
import { Problem, useAction } from './ui'

export type ScreenStateView = { id: number; name: string; note: string | null; width: number; height: number }

/** Pindah antar kondisi satu halaman; "Default" adalah screenshot bertanda (children). */
export function ScreenStates({ states, screenName, editId, children }: { states: ScreenStateView[]; screenName: string; editId?: number; children: React.ReactNode }) {
  const [id, setId] = useState<number>()
  const [adding, setAdding] = useState(false)
  const { run, error, busy } = useAction()
  const cur = states.find((s) => s.id === id)
  if (!states.length && !editId) return <>{children}</>
  return (
    <div className="stack">
      <div className="row">
        {states.length > 0 && <div className="seg wrap" role="group" aria-label={`States of ${screenName}`}>
          {[{ id: undefined, name: 'Default' }, ...states].map((s) => <button key={s.id ?? 0} type="button" aria-pressed={s.id === cur?.id} onClick={() => setId(s.id)}>{s.name}</button>)}
        </div>}
        {editId && !adding && <button type="button" onClick={() => setAdding(true)}>Add state</button>}
      </div>
      {editId && adding && <form className="card stack" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void run(() => send('POST', `/api/screens/${editId}/states`, f), (r) => { setAdding(false); setId(r.id) }) }}>
        <label className="f"><span>State name</span><input name="name" required maxLength={100} autoFocus placeholder="e.g. Validation error" /></label>
        <label className="f"><span>When it shows, what is validated</span><textarea name="note" maxLength={1000} /></label>
        <label className="f"><span>Screenshot</span><input type="file" name="file" required accept="image/png,image/jpeg,image/webp" /></label>
        <Problem error={error} />
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Uploading…' : 'Save state'}</button><button type="button" className="ghost" onClick={() => setAdding(false)}>Cancel</button></div>
      </form>}
      {cur ? <div className="stack">
        {cur.note && <p className="msg info" style={{ whiteSpace: 'pre-line' }}>{cur.note}</p>}
        <div className="shot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/screen-states/${cur.id}/image`} width={cur.width} height={cur.height} alt={`${screenName}: ${cur.name}`} />
        </div>
        {editId && <div><button type="button" className="danger" disabled={busy} onClick={() => { if (confirm(`Remove the state “${cur.name}”?`)) void run(() => send('DELETE', `/api/screen-states/${cur.id}`), () => setId(undefined)) }}>Remove this state</button></div>}
        {!adding && <Problem error={error} />}
      </div> : <div>{children}</div>}
    </div>
  )
}

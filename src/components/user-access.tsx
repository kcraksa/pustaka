'use client'
import { useState } from 'react'
import { send } from './api'
import { Dialog, Problem, useAction } from './ui'

type U = { id: number; name: string; version: number; team: 'frontend' | 'backend' | 'other'; isAdmin: boolean; appIds: number[] }
export function UserAccess({ user, apps }: { user: U; apps: { id: number; name: string }[] }) {
  const [open, setOpen] = useState(false)
  const [u, setU] = useState(user)
  const { run, error, busy } = useAction()
  return (
    <>
      <button type="button" onClick={() => { setU(user); setOpen(true) }}>Edit access</button>
      {open && <Dialog title={`Access for ${user.name}`} onClose={() => setOpen(false)}>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(() => send('PATCH', `/api/users/${u.id}`, { version: u.version, team: u.team, isAdmin: u.isAdmin, appIds: u.appIds }), () => setOpen(false)) }}>
          <label className="f"><span>Team</span><select value={u.team} onChange={(e) => setU({ ...u, team: e.target.value as U['team'] })}><option value="frontend">Frontend</option><option value="backend">Backend</option><option value="other">Other</option></select></label>
          <fieldset><legend>Can edit these apps</legend>{apps.map((a) => <label key={a.id} className="row"><input type="checkbox" checked={u.appIds.includes(a.id)} onChange={(e) => setU({ ...u, appIds: e.target.checked ? [...u.appIds, a.id] : u.appIds.filter((x) => x !== a.id) })} />{a.name}</label>)}{!apps.length && <span className="quiet">No apps yet.</span>}</fieldset>
          <label className="row"><input type="checkbox" checked={u.isAdmin} onChange={(e) => setU({ ...u, isAdmin: e.target.checked })} />Admin</label>
          <Problem error={error} />
          <button className="primary" disabled={busy}>Save</button>
        </form>
      </Dialog>}
    </>
  )
}

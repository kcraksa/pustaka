import { redirect } from 'next/navigation'
import { ArchiveButton } from '@/components/ui'
import { UserAccess } from '@/components/user-access'
import { db } from '@/lib/db'
import { pageUser } from '@/lib/session'
import { list } from '@/modules/crud'
import { KINDS, type Kind } from '@/modules/kinds'

export const metadata = { title: 'Users & archive' }
const TEAM = { frontend: 'Frontend', backend: 'Backend', other: 'Other' }
export default async function Page() {
  const user = await pageUser()
  if (!user.isAdmin) redirect('/')
  const [apps, users, archived] = await Promise.all([
    db.app.findMany({ where: { status: 'active' }, orderBy: { name: 'asc' } }), db.user.findMany({ include: { editorOf: true }, orderBy: { name: 'asc' } }),
    Promise.all((Object.keys(KINDS) as Kind[]).map(async (kind) => (await list(kind, new URLSearchParams({ status: 'archived' }))).map((r) => ({ kind, id: r.id, version: r.version, display: r.display, reason: r.archivedReason })))),
  ])
  const gone = archived.flat()
  return <>
    <div className="head"><h1>Users &amp; archive</h1></div>
    <section className="card scroll"><h2>Users</h2><p className="quiet small">New users appear here after they sign in.</p><table><thead><tr><th>Name</th><th>Team</th><th>Access</th><th></th></tr></thead><tbody>{users.map((u) => <tr key={u.id}><td>{u.name}<br /><span className="quiet small">{u.email}</span></td><td>{TEAM[u.team]}</td><td>{u.isAdmin ? 'Admin' : u.editorOf.length ? `Editor: ${u.editorOf.map((e) => apps.find((a) => a.id === e.appId)?.name ?? 'archived app').join(', ')}` : 'Viewer'}</td><td><UserAccess user={{ id: u.id, name: u.name, version: u.version, team: u.team, isAdmin: u.isAdmin, appIds: u.editorOf.map((e) => e.appId) }} apps={apps.map((a) => ({ id: a.id, name: a.name }))} /></td></tr>)}</tbody></table></section>
    <section className="card"><h2>Archive</h2>{gone.length ? <ul className="plain">{gone.map((a) => <li key={`${a.kind}${a.id}`} className="row between"><span>{KINDS[a.kind].label}: {a.display}<br /><span className="quiet small">{a.reason}</span></span><ArchiveButton kind={a.kind} id={a.id} version={a.version} archived /></li>)}</ul> : <p className="quiet">Nothing archived.</p>}</section>
  </>
}

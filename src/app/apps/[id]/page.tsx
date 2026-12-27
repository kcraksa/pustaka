import { Monitor, Route } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Crumb, History } from '@/components/bits'
import { EntityButton, QuickAdd } from '@/components/form'
import { ArchiveButton } from '@/components/ui'
import { canEditApp } from '@/lib/access'
import { db } from '@/lib/db'
import { pageUser } from '@/lib/session'

export const metadata = { title: 'App' }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await pageUser()
  const active = { where: { status: 'active' as const } }
  const a = await db.app.findUnique({
    where: { id: Number((await params).id) || 0 },
    include: { modules: { ...active, orderBy: { orderNo: 'asc' } }, roles: { ...active, orderBy: { id: 'asc' } }, editors: { include: { user: { select: { name: true } } } }, flows: { ...active, orderBy: { name: 'asc' } }, screens: { ...active, orderBy: { name: 'asc' } } },
  })
  if (!a) notFound()
  const on = a.status === 'active', edit = on && canEditApp(user, a.id)
  const list = (kind: 'app-roles' | 'modules', rows: { id: number; version: number; name: string; orderNo?: number }[]) => rows.length > 0 && <ul className="plain" style={{ marginBottom: '.9rem' }}>{rows.map((r) => <li key={r.id} className="row between"><span>{r.name}</span>{edit && <span className="row small"><EntityButton kind={kind} label="Edit" initial={{ id: r.id, version: r.version, name: r.name, orderNo: r.orderNo }} />{user.isAdmin && <ArchiveButton kind={kind} id={r.id} version={r.version} />}</span>}</li>)}</ul>
  return <>
    <div className="head"><div><Crumb href="/apps">Apps</Crumb><h1>{a.name}</h1><p className="quiet small"><code>{a.code}</code>{a.baseUrl && <> · <a href={a.baseUrl} target="_blank" rel="noreferrer">Open staging</a></>}{a.repoUrl && <> · <a href={a.repoUrl} target="_blank" rel="noreferrer">Repo</a></>}</p></div>
      {user.isAdmin && <div className="row">{on && <EntityButton kind="apps" label="Edit app" initial={{ id: a.id, version: a.version, name: a.name, code: a.code, baseUrl: a.baseUrl, repoUrl: a.repoUrl }} />}<ArchiveButton kind="apps" id={a.id} version={a.version} archived={!on} /></div>}</div>
    {!on && <p className="msg">Archived: {a.archivedReason}</p>}
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(360px, 100%), 1fr))', alignItems: 'start' }}>
      <section className="card"><h2>Roles</h2>
        <p className="quiet small">{a.roles.length ? 'Types of users in this app.' : 'This app has no roles. Leave it empty if everyone can do the same things.'}</p>
        {list('app-roles', a.roles)}{edit && <QuickAdd kind="app-roles" appId={a.id} label="Add role" placeholder="Separate with commas" />}</section>
      <section className="card"><h2>Modules</h2><p className="quiet small">Optional. Groups of flows.</p>
        {list('modules', a.modules)}{edit && <QuickAdd kind="modules" appId={a.id} label="Add module" placeholder="Separate with commas" />}</section>
      {([['flows', 'Flows', Route, a.flows], ['screens', 'Pages', Monitor, a.screens]] as const).map(([kind, title, Icon, rows]) => <section key={kind} className="card"><div className="row between" style={{ marginBottom: '.75rem' }}><h2 className="row" style={{ margin: 0 }}><Icon size={17} strokeWidth={1.8} />{title}</h2>{edit && (kind === 'flows' ? <EntityButton kind="flows" label="New flow" initial={{ appId: a.id }} goTo="/flows/:id/edit" /> : <Link className="btn" href={`/isi?app=${a.id}`}>Add page</Link>)}</div>
        {rows.length ? <ul className="plain">{rows.map((r) => <li key={r.id}><Link href={`/${kind}/${r.id}`}>{r.name}</Link>{'route' in r && <> <code className="quiet">{r.route}</code></>}</li>)}</ul> : <p className="quiet" style={{ margin: 0 }}>None yet.</p>}</section>)}
      <section className="card"><h2>Editors</h2><p style={{ margin: 0 }}>{a.editors.map((e) => e.user.name).join(', ') || <span className="quiet">None yet. Only admins can edit.</span>}</p>{user.isAdmin && <p className="small" style={{ margin: '.6rem 0 0' }}><Link href="/admin">Manage users</Link></p>}</section>
      <History entity="apps" id={a.id} />
    </div>
  </>
}

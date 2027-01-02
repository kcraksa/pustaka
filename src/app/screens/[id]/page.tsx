import { notFound } from 'next/navigation'
import { Crumb, fmt, History, UsageTable } from '@/components/bits'
import { EntityButton } from '@/components/form'
import { ScreenEditor } from '@/components/screen-editor'
import { ScreenStates } from '@/components/screen-states'
import { ArchiveButton } from '@/components/ui'
import { pageUser } from '@/lib/session'
import { screenPage } from '@/modules/screen-page'
import { usagesOf } from '@/modules/usages'

export const metadata = { title: 'Page' }
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ flow?: string }> }) {
  const user = await pageUser()
  const id = Number((await params).id) || 0
  const page = await screenPage(id, user)
  if (!page) notFound()

  const { s, g, editor } = page
  const from = g.flows.get(Number((await searchParams).flow))

  const gone = s.markers.filter((m) => m.status === 'archived')
  return (
    <>
      <div className="head"><div>{from ? <Crumb href={`/flows/${from.id}`}>{from.name}</Crumb> : <Crumb href="/screens">Pages</Crumb>}<h1>{s.name}</h1><p className="quiet">{s.app.name} · <code>{s.route}</code></p></div>
        <div className="row">{editor.canEdit && <EntityButton kind="screens" label="Rename" initial={{ id: s.id, version: s.version, name: s.name, route: s.route }} />}{user.isAdmin && <ArchiveButton kind="screens" id={s.id} version={s.version} archived={s.status === 'archived'} />}</div></div>
      {s.status === 'archived' && <p className="msg">Archived: {s.archivedReason}</p>}
      <ScreenStates states={s.states.map(({ id, name, note, width, height }) => ({ id, name, note, width, height }))} screenName={s.name} editId={editor.canEdit && editor.current ? s.id : undefined}>
        <div className="stack"><ScreenEditor {...editor} /></div>
      </ScreenStates>
      <div className="cols"><section className="card"><h2>Used in</h2><UsageTable usages={usagesOf(g, 'screens', s.id)} empty="Not in any flow yet." />
        {gone.length > 0 && <details style={{ marginTop: '1rem' }}><summary>{gone.length} archived markers</summary><ul className="plain">{gone.map((m) => <li key={m.id} className="row between"><span>{m.label}: {m.archivedReason} <span className="quiet small">({m.archivedAt && fmt(m.archivedAt)})</span></span>{user.isAdmin && <ArchiveButton kind="markers" id={m.id} version={m.version} archived />}</li>)}</ul></details>}</section>
      <History entity="screens" id={s.id} /></div>
    </>
  )
}

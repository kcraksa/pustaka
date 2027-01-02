import { Monitor, PenLine, Plug, Radar, Route } from 'lucide-react'
import Link from 'next/link'
import { actionText, Empty, fmtTime, Status } from '@/components/bits'
import { EntityButton } from '@/components/form'
import { canEditApp, canEditShared } from '@/lib/access'
import { db } from '@/lib/db'
import { pageUser, selectedApp } from '@/lib/session'
import { loadGraph } from '@/modules/graph'
import { isKind, KINDS } from '@/modules/kinds'
import { unfinished } from '@/modules/progress'
import { coverage } from '@/modules/views'

const HREF: Record<string, string> = { apps: '/apps', flows: '/flows', screens: '/screens', endpoints: '/endpoints', services: '/reference/services', tables: '/reference/tables', columns: '/reference/columns', events: '/reference/events', analyses: '/impact' }

export default async function Page() {
  const user = await pageUser()
  const app = await selectedApp()
  const [g, flows, logs] = await Promise.all([
    loadGraph(db),
    db.flow.findMany({ where: { status: 'active', ...(app && { appId: app }) }, include: { app: true }, orderBy: { name: 'asc' } }),
    // Data bersama tidak punya aplikasi, tetapi perubahannya tetap relevan untuk semua.
    db.auditLog.findMany({ where: { entity: { notIn: ['users', 'api-tokens'] }, ...(app && { OR: [{ appId: app }, { appId: null }] }) }, include: { user: { select: { name: true } } }, orderBy: { id: 'desc' }, take: 6 }),
  ])
  const editor = canEditShared(user)
  const c = coverage(g)
  const mine = app ? c.perApp.filter((a) => a.appId === app) : c.perApp
  const nameOf = (e: string, id: number): string | undefined => ({ apps: g.apps.get(id)?.name, flows: g.flows.get(id)?.name, screens: g.screens.get(id)?.name, endpoints: g.endpoints.get(id)?.label, services: g.services.get(id)?.label, tables: g.tables.get(id)?.label, columns: g.columns.get(id)?.label, events: g.events.get(id)?.label, markers: g.markers.get(id)?.label } as Record<string, string | undefined>)[e]
  const todoScreens = editor ? await unfinished([...g.apps.keys()].filter((id) => canEditApp(user, id) && (!app || app === id))) : []
  const start = [['/flows', Route, 'Read a flow', 'Follow each user action and its backend process.'], ['/screens', Monitor, 'Browse pages', 'Find screenshots, buttons and fields.'], ['/endpoints', Plug, 'Explore APIs', 'Read contracts and linked services.'], ['/impact', Radar, 'Check impact', 'See what a change affects.'], ...(editor ? [[app ? `/isi?app=${app}` : '/isi', PenLine, 'Add a page', 'Capture or document a screen.'] as const] : [])] as const
  return (
    <>
      <header className="doc-intro"><h1>Documentation</h1><p>Explore how your applications work, from user actions to the data and services behind them.</p></header>
      <div className="doc-actions">{start.map(([href, Icon, text, description]) => <Link key={text} href={href} className="card ask"><Icon size={20} strokeWidth={1.8} /><strong>{text}</strong><span>{description}</span></Link>)}</div>



      <div className="cols">
        <section className="card"><div className="row between" style={{ marginBottom: '.75rem' }}><h2 style={{ margin: 0 }}>Browse flows</h2><Link className="small" href="/flows">See all {flows.length}</Link></div>
          {!flows.length ? <Empty icon={Route} title="No flows yet" action={editor && <EntityButton kind="flows" label="New flow" goTo="/flows/:id/edit" initial={app ? { appId: app } : {}} />} />
            : <ul className="plain">{flows.slice(0, 8).map((f) => <li key={f.id} className="row between"><span><Link href={`/flows/${f.id}`}>{f.name}</Link>{f.goal && <div className="small quiet">{f.goal}</div>}{!app && <span className="small quiet"> · {f.app.name}</span>}</span><Status flow={f} /></li>)}</ul>}
        </section>
        <div className="stack">
          <section className="card"><h2>Pages checked</h2>{mine.length ? mine.map((a) => <div key={a.appId} style={{ marginBottom: '.85rem' }}><div className="row between small"><span>{a.name}</span><span className="quiet">{a.checked} of {a.total}</span></div><progress value={a.checked} max={a.total || 1} aria-label={`${a.name}: ${a.checked} of ${a.total} pages checked`} /></div>) : <p className="quiet" style={{ margin: 0 }}>No apps yet.</p>}</section>
          {todoScreens.length > 0 && <section className="card"><h2>Unfinished pages ({todoScreens.length})</h2>
        <ul className="plain">{todoScreens.slice(0, 5).map((t) => <li key={t.id} className="row between"><span><Link href={t.href}>{t.name}</Link>{!app && <span className="small quiet"> · {t.app}</span>}</span><span className="tag warn">{t.text}</span></li>)}</ul></section>}
          <details className="card"><summary>Recent changes</summary>{logs.length ? <ul className="plain small" style={{ marginTop: '.75rem' }}>{logs.map((l) => { const n = nameOf(l.entity, l.entityId), href = l.entity === 'markers' ? `/screens/${g.markers.get(l.entityId)?.screenId}?marker=${l.entityId}` : HREF[l.entity] && `${HREF[l.entity]}/${l.entityId}`; return <li key={l.id}>{l.user.name} {actionText(l.action)} {isKind(l.entity) ? KINDS[l.entity].label.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase()) : 'impact check'} {n && href ? <Link href={href}>{n}</Link> : n}<br /><span className="quiet">{fmtTime(l.createdAt)}</span></li> })}</ul> : <p className="quiet" style={{ margin: '.75rem 0 0' }}>No changes yet.</p>}</details>
        </div>
      </div>
    </>
  )
}

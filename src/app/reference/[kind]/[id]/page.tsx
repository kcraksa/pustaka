import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Crumb, History, UsageTable } from '@/components/bits'
import { EntityButton } from '@/components/form'
import { TraceEditor } from '@/components/trace-editor'
import { ArchiveButton, Unknown } from '@/components/ui'
import { canEditShared } from '@/lib/access'
import { db } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { pageUser, selectedApp } from '@/lib/session'
import { find } from '@/modules/crud'
import { loadGraph } from '@/modules/graph'
import { fieldsOf, KINDS, STEP_TYPES } from '@/modules/kinds'
import { traceSteps } from '@/modules/trace-steps'
import { usagesOf } from '@/modules/usages'

const IMPACT = { services: 'service', tables: 'table', columns: 'column', events: 'event' } as const
export const metadata = { title: 'Services & data' }

export default async function Page({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const user = await pageUser()
  const p = await params
  if (!Object.hasOwn(IMPACT, p.kind)) notFound()
  const kind = p.kind as keyof typeof IMPACT
  const id = Number(p.id) || 0
  const row = await find(db, kind, id).catch((e) => { if (e instanceof AppError) notFound(); throw e })
  const g = await loadGraph(db)
  const app = await selectedApp()
  const all = usagesOf(g, kind, id), usages = all.filter((u) => !app || !u.appId || u.appId === app)
  const active = row.status === 'active', edit = active && canEditShared(user)
  const tech = kind === 'services' ? row.code : kind === 'columns' ? `${row.table.name}.${row.name}` : row.name
  const consumers = kind === 'events' ? await db.eventConsumer.findMany({ where: { eventId: id, status: 'active' }, include: { service: true }, orderBy: { id: 'asc' } }) : []
  const jejak = await Promise.all(consumers.map((c) => traceSteps(db, { kind: 'event-consumers', id: c.id })))
  const columns = kind === 'tables' ? [...g.columns.values()].filter((c) => c.tableId === id) : []
  const own = kind === 'services' ? { label: row.ownerTeam ?? 'Owner team unknown' } : kind === 'columns' ? { label: `Table ${row.table.label}`, href: `/reference/tables/${row.tableId}` } : kind === 'events' ? { label: `Sent by ${row.producer.label}`, href: `/reference/services/${row.producerServiceId}` } : { label: row.service.label, href: `/reference/services/${row.serviceId}` }
  const initial = { id, version: row.version, ...Object.fromEntries(fieldsOf(kind).map((f) => [f.name, row[f.name]])) }
  return (
    <>
      <div className="head"><div><Crumb href={`/reference?tab=${kind === 'columns' ? 'tables' : kind}`}>{'Services & data'}</Crumb><h1>{row.label}</h1><p>{KINDS[kind].label} <code>{tech}</code></p><p className="quiet small">{own.href ? <Link href={own.href}>{own.label}</Link> : own.label}{kind === 'services' && row.repoUrl && <> · <a href={row.repoUrl} target="_blank" rel="noreferrer">Repo</a></>}</p></div>
        <div className="row"><Link className="btn" href={`/impact?entity=${IMPACT[kind]}&id=${id}`}>Impact check</Link>{edit && <EntityButton kind={kind} label="Edit" initial={initial} />}{user.isAdmin && <ArchiveButton kind={kind} id={id} version={row.version} archived={!active} />}</div></div>
      {!active && <p className="msg">Archived: {row.archivedReason}</p>}
      {kind === 'tables' && <section className="card"><div className="row between"><h2>Columns</h2>{edit && <EntityButton kind="columns" label="New column" initial={{ tableId: id }} />}</div>{columns.length ? <ul className="plain">{columns.map((c) => <li key={c.id}><Link href={`/reference/columns/${c.id}`}>{c.label}</Link> <code>{c.name}</code></li>)}</ul> : <Unknown />}</section>}
      {kind === 'events' && <section className="card stack">
        <div className="row between"><h2>Received by</h2>{edit && <EntityButton kind="event-consumers" label="Add receiver" initial={{ eventId: id }} />}</div>
        {!consumers.length && <p className="quiet">No receivers yet.</p>}
        {consumers.map((c, i) => <div key={c.id} className="card stack"><div className="row between"><h3><Link href={`/reference/services/${c.serviceId}`}>{c.service.label}</Link> <code>{c.subscription}</code></h3>{user.isAdmin && <ArchiveButton kind="event-consumers" id={c.id} version={c.version} />}</div>
          {jejak[i].length ? <ol className="path">{jejak[i].map((s) => <li key={s.id}>{s.description} <span className="quiet small">({STEP_TYPES[s.type]}{s.type !== 'rule' && `, if it fails: ${s.onFailure ?? 'unknown'}`})</span></li>)}</ol> : <p className="quiet">Not filled in yet.</p>}
          {edit && <div><TraceEditor url={`/api/event-consumers/${c.id}/trace-steps`} version={c.version} steps={jejak[i]} /></div>}</div>)}
        <div><h3>Topic</h3>{row.topic ? <code>{row.topic}</code> : <Unknown />}</div><div><h3>Data</h3>{row.payload ? <pre tabIndex={0}>{row.payload}</pre> : <Unknown />}</div>
      </section>}
      <section className="card"><h2>{kind === 'services' ? 'What it contains' : 'Where it is used'}</h2><UsageTable usages={usages} elsewhere={all.length - usages.length} empty={kind === 'services' ? 'Nothing here yet.' : undefined} /></section>
      <History entity={kind} id={id} />
    </>
  )
}

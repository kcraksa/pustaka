import { Database } from 'lucide-react'
import Link from 'next/link'
import { Empty } from '@/components/bits'
import { EntityButton } from '@/components/form'
import { Tabs } from '@/components/nav'
import { canEditShared } from '@/lib/access'
import { db } from '@/lib/db'
import { pageUser } from '@/lib/session'

export const metadata = { title: 'Services & data' }
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await pageUser()
  const q = (await searchParams).tab
  const tab = q === 'tables' || q === 'events' ? q : 'services'
  const where = { status: 'active' as const }
  const [services, tables, events] = await Promise.all([
    db.service.findMany({ where, orderBy: { code: 'asc' } }),
    db.dbTable.findMany({ where, include: { service: true, columns: { where, orderBy: { name: 'asc' } } }, orderBy: { name: 'asc' } }),
    db.event.findMany({ where, include: { producer: true, consumers: { where, include: { service: true } } }, orderBy: { name: 'asc' } }),
  ])
  const shared = canEditShared(user)
  return <>
    <div className="head"><h1>Services &amp; data</h1></div>
    <Tabs label="Type" items={([['services', 'Services', services], ['tables', 'Tables', tables], ['events', 'Events', events]] as const).map(([k, t, rows]) => ({ href: `/reference?tab=${k}`, label: `${t} (${rows.length})`, on: tab === k }))} />
    {tab === 'services' && <section className="card scroll"><div className="row between"><h2>Services</h2>{shared && <EntityButton kind="services" label="New service" />}</div>{services.length > 0 ? <table><thead><tr><th>Name</th><th>Code</th><th>Owner team</th></tr></thead><tbody>{services.map((s) => <tr key={s.id}><td><Link href={`/reference/services/${s.id}`}>{s.label}</Link></td><td><code>{s.code}</code></td><td>{s.ownerTeam ?? <span className="quiet">–</span>}</td></tr>)}</tbody></table> : <Empty icon={Database} title="No services yet" />}</section>}
    {tab === 'tables' && <section className="card scroll"><div className="row between"><h2>Tables</h2>{shared && <span className="row"><EntityButton kind="tables" label="New table" /><EntityButton kind="columns" label="New column" /></span>}</div>{tables.length > 0 ? <table><thead><tr><th>Table</th><th>Service</th><th>Columns</th></tr></thead><tbody>{tables.map((t) => <tr key={t.id}><td><Link href={`/reference/tables/${t.id}`}>{t.label}</Link><br /><code>{t.name}</code></td><td><code>{t.service.code}</code></td><td>{t.columns.map((c, i) => <span key={c.id}>{i > 0 && ', '}<Link href={`/reference/columns/${c.id}`}><code>{c.name}</code></Link></span>)}{!t.columns.length && <span className="quiet">–</span>}</td></tr>)}</tbody></table> : <Empty icon={Database} title="No tables yet" />}</section>}
    {tab === 'events' && <section className="card scroll"><div className="row between"><h2>Events</h2>{shared && <EntityButton kind="events" label="New event" />}</div>{events.length > 0 ? <table><thead><tr><th>Event</th><th>Sent by</th><th>Received by</th></tr></thead><tbody>{events.map((e) => <tr key={e.id}><td><Link href={`/reference/events/${e.id}`}>{e.label}</Link><br /><code>{e.name}</code></td><td><code>{e.producer.code}</code></td><td>{e.consumers.map((c) => c.service.code).join(', ') || <span className="quiet">–</span>}</td></tr>)}</tbody></table> : <Empty icon={Database} title="No events yet" />}</section>}
  </>
}

import { Scale } from 'lucide-react'
import Link from 'next/link'
import { Empty } from '@/components/bits'
import { Filter, Filters, Tabs } from '@/components/nav'
import { db } from '@/lib/db'
import { pageUser, selectedApp } from '@/lib/session'
import { loadGraph } from '@/modules/graph'
import { roleMatrix, rules } from '@/modules/views'

export const metadata = { title: 'Rules' }
type Q = { flow?: string; screen?: string; service?: string; role?: string; tab?: string }
export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  await pageUser()
  const q = await searchParams
  const app = await selectedApp()
  const [g, appRoles] = await Promise.all([loadGraph(db), db.appRole.findMany({ where: { status: 'active' }, orderBy: { id: 'asc' } })])
  const matrixTab = q.tab === 'role'
  const list = matrixTab ? [] : rules(g, { app, flow: Number(q.flow) || undefined, screen: Number(q.screen) || undefined, service: q.service || undefined, role: q.role || undefined })
  const inApp = <T extends { appId: number }>(x: T) => !app || x.appId === app
  const pick = (name: keyof Q, label: string, opts: [string, string][]) => opts.length > 0 && <Filter name={name} label={label} value={q[name]} options={opts} />
  const matrix = matrixTab ? roleMatrix(g, appRoles, app) : []
  const withRole = list.some((r) => r.roles.length)
  return <>
    <div className="head"><h1>Rules</h1></div>
    <Tabs label="View" items={[{ href: '/rules', label: 'Rules', on: !matrixTab }, { href: '/rules?tab=role', label: 'Who can do what', on: matrixTab }]} />
    {matrixTab ? <>
      {matrix.filter((m) => m.roles.length).map((m) => <section key={m.appId} className="card scroll"><div className="row between"><h2>{m.app}</h2><Link className="small" href={`/apps/${m.appId}`}>Edit roles</Link></div>{m.rows.length ? <table><thead><tr><th>Flow and action</th>{m.roles.map((r) => <th key={r}>{r}</th>)}</tr></thead><tbody>{m.rows.map((r) => <tr key={r.key}><td style={{ paddingLeft: r.type === 'aksi' ? '2.25rem' : undefined }}><Link href={r.href} style={{ fontWeight: r.type === 'flow' ? 600 : 400 }}>{r.label}</Link></td>{r.cells.map((c, i) => <td key={i}>{c === 'Yes' ? <span className="tag ok">Yes</span> : c === 'No' ? <span className="tag bad">No</span> : <span className="quiet small">?</span>}</td>)}</tr>)}</tbody></table> : <p className="quiet">No flows or buttons yet.</p>}</section>)}
      {matrix.some((m) => !m.roles.length) && <p className="quiet small">No roles: {matrix.filter((m) => !m.roles.length).map((m, i) => <span key={m.appId}>{i > 0 && ', '}<Link href={`/apps/${m.appId}`}>{m.app}</Link></span>)}</p>}
      {!matrix.length && <div className="card"><Empty title="No apps yet" /></div>}
    </> : <>
      <Filters>{pick('flow', 'Flow', [...g.flows.values()].filter(inApp).map((f) => [String(f.id), f.name]))}{pick('screen', 'Page', [...g.screens.values()].filter(inApp).map((s) => [String(s.id), s.name]))}{pick('service', 'Service', [...g.services.values()].map((s) => [s.code, s.code]))}{pick('role', 'Role', [...new Set(appRoles.filter(inApp).map((r) => r.name))].map((r) => [r, r]))}</Filters>
      <div className="card scroll">{list.length ? <table><thead><tr><th>Rule</th><th>Where</th><th>Flow</th>{withRole && <th>Role</th>}</tr></thead><tbody>{list.map((r) => <tr key={r.key}><td>{r.text}<br /><span className="tag">{r.type}</span></td><td><Link href={r.href}>{r.where}</Link>{r.service && <><br /><code className="quiet">{r.service}</code></>}</td><td>{r.flows.length ? r.flows.map((f, i) => <span key={f.id}>{i > 0 && ', '}<Link href={`/flows/${f.id}`}>{f.name}</Link></span>) : <span className="quiet">–</span>}</td>{withRole && <td>{r.roles.join(', ') || <span className="quiet">–</span>}</td>}</tr>)}</tbody></table> : <Empty icon={Scale} title="No rules found" />}</div>
    </>}
  </>
}

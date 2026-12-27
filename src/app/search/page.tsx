import Link from 'next/link'
import { Filter, Filters } from '@/components/nav'
import { Menu } from '@/components/ui'
import { UsageTable } from '@/components/bits'
import { db } from '@/lib/db'
import { pageUser, selectedApp } from '@/lib/session'
import { groupBy, loadGraph } from '@/modules/graph'
import { METHODS } from '@/modules/path'
import { groupHits, SEARCH_TYPES, searchPath, searchWords } from '@/modules/search'
import { coverage, coverageText } from '@/modules/views'

export const metadata = { title: 'Search' }
type Q = { q?: string; type?: string; service?: string; method?: string; role?: string; screen?: string; group?: string }
export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  await pageUser()
  const s = await searchParams
  const q = (typeof s.q === 'string' ? s.q : '').trim().slice(0, 500)
  const app = await selectedApp()
  const g = await loadGraph(db)
  if (!q) return <><h1>Search</h1><section className="card"><h2>What you can type</h2><dl><dt>A name</dt><dd>discount, save order</dd><dt>An API</dt><dd><code>/orders</code> or <code>POST /orders</code></dd><dt>A column</dt><dd><code>orders.discount</code></dd><dt>An event</dt><dd><code>order.created</code></dd></dl></section></>
  const method = METHODS.find((m) => m === s.method)
  const paths = await searchPath(g, q, { app, service: s.service || undefined, method, role: s.role || undefined, screen: Number(s.screen) || undefined })
  const words = paths ? null : await searchWords(q, s.type || undefined, app)
  const pick = (name: keyof Q, label: string, opts: [string, string][], all = 'All') => opts.length > 0 && <Filter name={name} label={label} value={s[name]} all={all} options={opts} />
  const roles = [...new Set([...g.markers.values()].flatMap((m) => m.yes))].sort()
  const filters = new URLSearchParams(Object.entries({ ...s, q, app: app ? String(app) : '' }).filter((x): x is [string, string] => typeof x[1] === 'string' && !!x[1]))
  const byScreen = s.group === 'screen' && paths ? groupBy(paths.flatMap((e) => e.usages.map((u) => ({ ...u, how: `${e.method} ${e.path} · ${u.how}` }))), (u) => (u.screenId ? g.screens.get(u.screenId)!.name : 'Called by services')) : null
  return <>
    <div className="head"><div><h1>Results for “{q}”</h1><p className="quiet small">{coverageText(coverage(g))}</p></div><Menu label="Export"><a href={`/api/export/search/results?${filters}&format=md`}>Markdown</a><a href={`/api/export/search/results?${filters}&format=csv`}>CSV</a></Menu></div>
    <Filters><input type="hidden" name="q" value={q} />
      {paths ? <>{pick('service', 'Service', [...g.services.values()].map((x) => [x.code, x.code]))}{pick('method', 'Method', METHODS.map((m) => [m, m]))}{pick('screen', 'Page', [...g.screens.values()].map((x) => [String(x.id), x.name]))}{pick('role', 'Role', roles.map((r) => [r, r]))}{pick('group', 'Group by', [['screen', 'Page']], 'API')}</> : pick('type', 'Type', SEARCH_TYPES.map((t) => [t, t]))}</Filters>
    {paths && !paths.length && <p className="msg">No API found here. It may still exist, so check the code and logs too.</p>}
    {byScreen ? [...byScreen].map(([name, usages]) => <section key={name} className="card"><h2>{name}</h2><UsageTable usages={usages} /></section>)
      : paths?.map((e) => <section key={e.id} className="card"><h2><Link href={`/endpoints/${e.id}`}>{e.label}</Link> <code>{e.method} {e.path}</code></h2><p className="quiet small"><code>{e.service}</code>{e.gatewayPath && <> · gateway <code>{e.gatewayPath}</code></>}</p><UsageTable usages={e.usages} elsewhere={e.elsewhere} /></section>)}
    {words && <>{!words.hits.length && <p className="msg">Nothing found{app ? ' in this app' : ''}. Try another word.</p>}
      {[...groupHits(words.hits)].map(([type, list]) => <section key={type} className="card"><h2>{type}</h2><ul className="plain">{list.map((h) => <li key={h.id}><Link href={h.href}>{h.label}</Link> {h.tech && <code>{h.tech}</code>}{h.note && <><br /><span className="quiet small">{h.note}</span></>}</li>)}</ul></section>)}
      {words.elsewhere > 0 && <p className="small">{words.elsewhere} more in other apps. Choose “All apps” on the left to see them.</p>}</>}
  </>
}

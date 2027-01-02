import { Monitor, Pencil } from 'lucide-react'
import Link from 'next/link'
import { Empty } from '@/components/bits'
import { canEditApp, canEditShared } from '@/lib/access'
import { db } from '@/lib/db'
import { pageUser, selectedApp } from '@/lib/session'

export const metadata = { title: 'Pages' }
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await pageUser()
  const app = await selectedApp()
  const query = (await searchParams).q?.trim() ?? ''
  const all = await db.screen.findMany({ where: { status: 'active', ...(app && { appId: app }) }, include: { app: true, versions: { select: { state: true } }, markers: { where: { status: 'active' }, select: { _count: { select: { usages: true } } } } }, orderBy: [{ app: { name: 'asc' } }, { name: 'asc' }] })
  const rows = all.filter(s => !query || [s.name, s.route, s.app.name].some(v => v.toLowerCase().includes(query.toLowerCase())))
  const add = canEditShared(user) && <Link className="btn primary" href={app ? `/isi?app=${app}` : '/isi'}>Add page</Link>
  return <>
    <div className="head"><div><h1>Pages</h1><p className="quiet">Find a screen and the actions documented on it.</p></div>{all.length > 0 && <div className="row">{add}</div>}</div>
    {all.length > 0 && <form className="catalog-tools" action="/screens"><input type="search" name="q" defaultValue={query} aria-label="Find pages" placeholder="Find a page or URL…" /><button>Search</button>{query && <Link href="/screens">Clear</Link>}<span className="small quiet">{rows.length} of {all.length} pages</span></form>}
    <div className="card scroll">{rows.length ? <table><thead><tr><th>Page</th>{!app && <th>App</th>}<th>Address</th><th>Markers</th><th>Screenshot</th>{add && <th><span className="sr">Edit</span></th>}</tr></thead><tbody>{rows.map((s) => { return <tr key={s.id}><td><Link className="catalog-title" href={`/screens/${s.id}`}><Monitor size={18}/><strong>{s.name}</strong></Link></td>{!app && <td>{s.app.name}</td>}<td><code>{s.route}</code></td><td>{s.markers.length || <span className="quiet">–</span>}</td><td>{s.versions.some((v) => v.state === 'review') ? <span className="tag dot warn">New version to check</span> : s.versions.length ? <span className="tag dot ok">Done</span> : <span className="tag dot">Missing</span>}</td>{add && <td>{canEditApp(user, s.appId) && <Link className="nowrap" href={`/screens/${s.id}?edit=1`} aria-label={`Edit ${s.name}`}><Pencil size={14} /> Edit</Link>}</td>}</tr> })}</tbody></table>
      : <Empty icon={Monitor} title={all.length ? "No matching pages" : "No pages yet"} action={all.length ? <Link href="/screens">Clear search</Link> : add} />}</div>
  </>
}

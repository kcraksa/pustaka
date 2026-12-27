import { Monitor, Pencil } from 'lucide-react'
import Link from 'next/link'
import { Empty } from '@/components/bits'
import { canEditApp, canEditShared } from '@/lib/access'
import { db } from '@/lib/db'
import { pageUser, selectedApp } from '@/lib/session'

export const metadata = { title: 'Pages' }
export default async function Page() {
  const user = await pageUser()
  const app = await selectedApp()
  const rows = await db.screen.findMany({ where: { status: 'active', ...(app && { appId: app }) }, include: { app: true, versions: { select: { state: true } }, markers: { where: { status: 'active' }, select: { _count: { select: { usages: true } } } } }, orderBy: [{ app: { name: 'asc' } }, { name: 'asc' }] })
  const add = canEditShared(user) && <Link className="btn primary" href={app ? `/isi?app=${app}` : '/isi'}>Add page</Link>
  return <>
    <div className="head"><h1>Pages</h1>{rows.length > 0 && <div className="row">{add}</div>}</div>
    <div className="card scroll">{rows.length ? <table><thead><tr><th>Page</th>{!app && <th>App</th>}<th>Address</th><th>Markers</th><th>Screenshot</th>{add && <th><span className="sr">Edit</span></th>}</tr></thead><tbody>{rows.map((s) => { return <tr key={s.id}><td><Link href={`/screens/${s.id}`}>{s.name}</Link></td>{!app && <td>{s.app.name}</td>}<td><code>{s.route}</code></td><td>{s.markers.length || <span className="quiet">–</span>}</td><td>{s.versions.some((v) => v.state === 'review') ? <span className="tag dot warn">New version to check</span> : s.versions.length ? <span className="tag dot ok">Done</span> : <span className="tag dot">Missing</span>}</td>{add && <td>{canEditApp(user, s.appId) && <Link className="nowrap" href={`/screens/${s.id}?edit=1`} aria-label={`Edit ${s.name}`}><Pencil size={14} /> Edit</Link>}</td>}</tr> })}</tbody></table>
      : <Empty icon={Monitor} title="No pages yet" action={add} />}</div>
  </>
}

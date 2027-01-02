import { Pencil, Route } from 'lucide-react'
import Link from 'next/link'
import { Empty, Status, StatusGuide } from '@/components/bits'
import { EntityButton } from '@/components/form'
import { canEditApp, canEditShared } from '@/lib/access'
import { db } from '@/lib/db'
import { pageUser, selectedApp } from '@/lib/session'

export const metadata = { title: 'Flows' }
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await pageUser()
  const app = await selectedApp()
  const query = (await searchParams).q?.trim() ?? ''
  const all = await db.flow.findMany({ where: { status: 'active', ...(app && { appId: app }) }, include: { app: true, module: true, _count: { select: { steps: true } } }, orderBy: [{ app: { name: 'asc' } }, { module: { orderNo: 'asc' } }, { name: 'asc' }] })
  const flows = all.filter(f => !query || [f.name, f.goal, f.app.name, f.module?.name].some(v => v?.toLowerCase().includes(query.toLowerCase())))
  const editor = canEditShared(user)
  const add = editor && <EntityButton kind="flows" label="New flow" goTo="/flows/:id/edit" primary initial={app ? { appId: app } : {}} />
  const withModule = flows.some((f) => f.module)
  return <>
    <div className="head"><div><h1>Flows</h1><p className="quiet">Read business processes step by step.</p></div>{all.length > 0 && <div className="row">{add}</div>}</div>
    {all.length > 0 && <form className="catalog-tools" action="/flows"><input name="q" type="search" aria-label="Find flows" defaultValue={query} placeholder="Find a flow, app or module…" /><button>Search</button>{query && <Link href="/flows">Clear</Link>}<span className="quiet small">{flows.length} of {all.length} flows</span></form>}
    {flows.length ? <>
      <div className="card scroll"><table><thead><tr><th>Flow</th>{!app && <th>App</th>}{withModule && <th>Module</th>}<th>Steps</th><th>Status</th>{editor && <th><span className="sr">Edit</span></th>}</tr></thead><tbody>{flows.map((f) => <tr key={f.id}><td><Link className="catalog-title" href={`/flows/${f.id}`}><Route size={19}/><span><strong>{f.name}</strong>{f.goal && <small>{f.goal}</small>}</span></Link></td>{!app && <td>{f.app.name}</td>}{withModule && <td>{f.module?.name ?? <span className="quiet">–</span>}</td>}<td>{f._count.steps}</td><td><Status flow={f} /></td>{editor && <td>{canEditApp(user, f.appId) && <Link className="nowrap" href={`/flows/${f.id}/edit`} aria-label={`Edit ${f.name}`}><Pencil size={14} /> Edit</Link>}</td>}</tr>)}</tbody></table></div>
      <details className="small"><summary className="quiet">What do the statuses mean?</summary><div className="card" style={{ marginTop: '.6rem', maxWidth: 640 }}><StatusGuide /></div></details>
    </> : <div className="card"><Empty icon={Route} title={all.length ? "No matching flows" : "No flows yet"} action={all.length ? <Link href="/flows">Clear search</Link> : add}>A flow is the pages a user goes through to finish one task.</Empty></div>}
  </>
}

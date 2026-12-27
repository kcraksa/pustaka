import { Pencil, Route } from 'lucide-react'
import Link from 'next/link'
import { Empty, Status, StatusGuide } from '@/components/bits'
import { EntityButton } from '@/components/form'
import { canEditApp, canEditShared } from '@/lib/access'
import { db } from '@/lib/db'
import { pageUser, selectedApp } from '@/lib/session'

export const metadata = { title: 'Flows' }
export default async function Page() {
  const user = await pageUser()
  const app = await selectedApp()
  const flows = await db.flow.findMany({ where: { status: 'active', ...(app && { appId: app }) }, include: { app: true, module: true, _count: { select: { steps: true } } }, orderBy: [{ app: { name: 'asc' } }, { module: { orderNo: 'asc' } }, { name: 'asc' }] })
  const editor = canEditShared(user)
  const add = editor && <EntityButton kind="flows" label="New flow" goTo="/flows/:id/edit" primary initial={app ? { appId: app } : {}} />
  const withModule = flows.some((f) => f.module)
  return <>
    <div className="head"><h1>Flows</h1>{flows.length > 0 && <div className="row">{add}</div>}</div>
    {flows.length ? <>
      <div className="card scroll"><table><thead><tr><th>Flow</th>{!app && <th>App</th>}{withModule && <th>Module</th>}<th>Steps</th><th>Status</th>{editor && <th><span className="sr">Edit</span></th>}</tr></thead><tbody>{flows.map((f) => <tr key={f.id}><td><Link href={`/flows/${f.id}`}>{f.name}</Link></td>{!app && <td>{f.app.name}</td>}{withModule && <td>{f.module?.name ?? <span className="quiet">–</span>}</td>}<td>{f._count.steps}</td><td><Status flow={f} /></td>{editor && <td>{canEditApp(user, f.appId) && <Link className="nowrap" href={`/flows/${f.id}/edit`} aria-label={`Edit ${f.name}`}><Pencil size={14} /> Edit</Link>}</td>}</tr>)}</tbody></table></div>
      <details className="small"><summary className="quiet">What do the statuses mean?</summary><div className="card" style={{ marginTop: '.6rem', maxWidth: 640 }}><StatusGuide /></div></details>
    </> : <div className="card"><Empty icon={Route} title="No flows yet" action={add}>A flow is the pages a user goes through to finish one task.</Empty></div>}
  </>
}

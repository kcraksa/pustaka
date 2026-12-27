import { Plug } from 'lucide-react'
import Link from 'next/link'
import { Empty } from '@/components/bits'
import { Menu } from '@/components/ui'
import { Filter, Filters } from '@/components/nav'
import { EntityButton } from '@/components/form'
import { ImportPustaka } from '@/components/import-pustaka'
import { ImportOpenApi } from '@/components/import-openapi'
import { canEditShared } from '@/lib/access'
import { db } from '@/lib/db'
import { pageUser } from '@/lib/session'
import { groupBy, loadGraph } from '@/modules/graph'

export const metadata = { title: 'APIs' }
export default async function Page({ searchParams }: { searchParams: Promise<{ service?: string }> }) {
  const user = await pageUser()
  const only = Number((await searchParams).service) || undefined
  const [g, missing] = await Promise.all([loadGraph(db), db.endpoint.findMany({ where: { missingInImport: true, status: 'active' }, select: { id: true } })])
  const lost = new Set(missing.map((m) => m.id))
  const uses = groupBy(g.usages, (u) => u.endpointId), calls = groupBy(g.steps.filter((s) => s.type === 'call'), (s) => s.endpointId)
  const groups = groupBy([...g.endpoints.values()].filter((e) => !only || e.serviceId === only), (e) => e.serviceId)
  return <>
    <div className="head"><h1>APIs</h1>{canEditShared(user) && <div className="row"><EntityButton kind="endpoints" label="New API" goTo="/endpoints/:id" primary initial={only ? { serviceId: only } : {}} /><Menu label="Import"><ImportOpenApi /><ImportPustaka /></Menu></div>}</div>
    {g.services.size > 1 && <Filters><Filter name="service" label="Service" value={only ? String(only) : undefined} options={[...g.services.values()].map((s) => [s.id, `${s.label} · ${s.code}`])} /></Filters>}
    {!groups.size && <div className="card"><Empty icon={Plug} title="No APIs yet">Importing an OpenAPI file is the fastest way to start.</Empty></div>}
    {[...groups].map(([id, list]) => <section key={id} className="card scroll"><h2><Link href={`/reference/services/${id}`}>{g.services.get(id)?.label}</Link> <code>{g.services.get(id)?.code}</code></h2><table><thead><tr><th>API</th><th>Address</th><th>Used by</th></tr></thead><tbody>{list.map((e) => <tr key={e.id}><td><Link href={`/endpoints/${e.id}`}>{e.label}</Link>{lost.has(e.id) && <> <span className="tag warn">Not in the imported file</span></>}</td><td><code>{e.method} {e.path}</code></td><td>{uses.has(e.id) || calls.has(e.id) ? [uses.has(e.id) && `${uses.get(e.id)!.length} ${uses.get(e.id)!.length === 1 ? 'button or field' : 'buttons or fields'}`, calls.has(e.id) && `${calls.get(e.id)!.length} ${calls.get(e.id)!.length === 1 ? 'service' : 'services'}`].filter(Boolean).join(', ') : <span className="quiet">–</span>}</td></tr>)}</tbody></table></section>)}
  </>
}

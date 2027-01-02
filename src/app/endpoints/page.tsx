import { Plug } from 'lucide-react'
import Link from 'next/link'
import { Empty } from '@/components/bits'
import { Menu } from '@/components/ui'
import { EntityButton } from '@/components/form'
import { ImportPustaka } from '@/components/import-pustaka'
import { ImportOpenApi } from '@/components/import-openapi'
import { canEditShared } from '@/lib/access'
import { db } from '@/lib/db'
import { pageUser } from '@/lib/session'
import { groupBy, loadGraph } from '@/modules/graph'

export const metadata = { title: 'APIs' }
export default async function Page({ searchParams }: { searchParams: Promise<{ service?: string; q?: string }> }) {
  const user = await pageUser()
  const params = await searchParams
  const only = Number(params.service) || undefined
  const query = params.q?.trim() ?? ''
  const [g, missing] = await Promise.all([loadGraph(db), db.endpoint.findMany({ where: { missingInImport: true, status: 'active' }, select: { id: true } })])
  const lost = new Set(missing.map((m) => m.id))
  const uses = groupBy(g.usages, (u) => u.endpointId), calls = groupBy(g.steps.filter((s) => s.type === 'call'), (s) => s.endpointId)
  const groups = groupBy([...g.endpoints.values()].filter((e) => (!only || e.serviceId === only) && (!query || [e.label, e.method + ' ' + e.path, g.services.get(e.serviceId)?.label].some(v=>v?.toLowerCase().includes(query.toLowerCase())))), (e) => e.serviceId)
  return <>
    <div className="head"><div><h1>APIs</h1><p className="quiet">Explore API contracts and their relationships.</p></div>{canEditShared(user) && <div className="row"><EntityButton kind="endpoints" label="New API" goTo="/endpoints/:id" primary initial={only ? { serviceId: only } : {}} /><Menu label="Import"><ImportOpenApi /><ImportPustaka /></Menu></div>}</div>
    <form action="/endpoints" className="catalog-tools"><input type="search" name="q" aria-label="Find APIs" placeholder="Find an API or path…" defaultValue={query}/>{g.services.size>1&&<label className="row small">Service <select name="service" defaultValue={only??''}><option value="">All services</option>{[...g.services.values()].map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>}<button>Search</button>{(query||only)&&<Link href="/endpoints">Clear</Link>}<span className="quiet small">{[...groups.values()].reduce((n,list)=>n+list.length,0)} APIs</span></form>
    {!groups.size && <div className="card"><Empty icon={Plug} title={query || only ? "No matching APIs" : "No APIs yet"}>Importing an OpenAPI file is the fastest way to start.</Empty></div>}
    {[...groups].map(([id, list]) => <section key={id} className="card scroll"><h2><Link href={`/reference/services/${id}`}>{g.services.get(id)?.label}</Link> <code>{g.services.get(id)?.code}</code></h2><table><thead><tr><th>API</th><th>Address</th><th>Used by</th></tr></thead><tbody>{list.map((e) => <tr key={e.id}><td><Link href={`/endpoints/${e.id}`}>{e.label}</Link>{lost.has(e.id) && <> <span className="tag warn">Not in the imported file</span></>}</td><td><span className="method" data-method={e.method}>{e.method}</span> <code>{e.path}</code></td><td>{uses.has(e.id) || calls.has(e.id) ? [uses.has(e.id) && `${uses.get(e.id)!.length} ${uses.get(e.id)!.length === 1 ? 'button or field' : 'buttons or fields'}`, calls.has(e.id) && `${calls.get(e.id)!.length} ${calls.get(e.id)!.length === 1 ? 'service' : 'services'}`].filter(Boolean).join(', ') : <span className="quiet">–</span>}</td></tr>)}</tbody></table></section>)}
  </>
}

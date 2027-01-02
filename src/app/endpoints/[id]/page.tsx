import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Crumb, History, UsageTable } from '@/components/bits'
import { CurlBox } from '@/components/curl'
import { EntityButton } from '@/components/form'
import { TraceEditor } from '@/components/trace-editor'
import { TracePanel } from '@/components/trace-panel'
import { ArchiveButton, Unknown } from '@/components/ui'
import { canEditShared } from '@/lib/access'
import { db } from '@/lib/db'
import { pageUser, selectedApp } from '@/lib/session'
import { loadGraph, trace } from '@/modules/graph'
import { traceSteps } from '@/modules/trace-steps'
import { usagesOf } from '@/modules/usages'

export const metadata = { title: 'API' }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await pageUser()
  const id = Number((await params).id) || 0
  const app = await selectedApp()
  const [e, g, steps] = await Promise.all([db.endpoint.findUnique({ where: { id }, include: { service: true, errors: { orderBy: { httpStatus: 'asc' } } } }), loadGraph(db), traceSteps(db, { kind: 'endpoints', id })])
  if (!e) notFound()
  const active = e.status === 'active', edit = active && canEditShared(user)
  const all = usagesOf(g, 'endpoints', id), usages = all.filter((u) => !app || !u.appId || u.appId === app)
  return (
    <>
      <div className="head"><div><Crumb href="/endpoints">APIs</Crumb><h1>{e.label}</h1><p><span className="method" data-method={e.method}>{e.method}</span> <code>{e.path}</code>{e.gatewayPath && <> · gateway <code>{e.gatewayPath}</code></>}</p><p className="quiet small"><Link href={`/reference/services/${e.serviceId}`}>{e.service.label}</Link>{e.service.ownerTeam && ` · ${e.service.ownerTeam}`}</p></div>
        <div className="row"><Link className="btn" href={`/impact?entity=endpoint&id=${id}`}>Impact check</Link>{edit && <EntityButton kind="endpoints" label="Edit API" initial={{ id: e.id, version: e.version, label: e.label, method: e.method, path: e.path, gatewayPath: e.gatewayPath, request: e.request, response: e.response, errors: e.errors.map(({ httpStatus, meaning, userSees }) => ({ httpStatus, meaning, userSees })) }} />}{user.isAdmin && <ArchiveButton kind="endpoints" id={id} version={e.version} archived={!active} />}</div></div>
      {!active && <p className="msg">Archived: {e.archivedReason}</p>}
      {e.missingInImport && <p className="msg">This API is not in the last imported file. Ask the owner team if it was removed.</p>}
      <nav className="doc-jump" aria-label="API sections">{active&&<a href="#process">Process</a>}<a href="#usage">Where used</a><a href="#contract">Data & contract</a><a href="#curl">cURL</a></nav>
      {active && <section id="process" className="panel"><header><h2>What happens when it is called</h2></header>{steps.length > 0 ? <TracePanel trace={trace(g, id)} /> : <div><p className="quiet" style={{ margin: 0 }}>Not filled in yet.</p></div>}{edit && <div><TraceEditor url={`/api/endpoints/${id}/trace-steps`} version={e.version} steps={steps} /></div>}</section>}
      <section id="usage" className="card"><h2>Where it is used</h2><UsageTable usages={usages} elsewhere={all.length - usages.length} /></section>
      <div className="cols">
        <section id="contract" className="card stack"><h2>Data</h2>
          <details open={!!e.request && e.request.length < 800}><summary>Request</summary>{e.request ? <pre tabIndex={0}>{e.request}</pre> : <Unknown />}</details>
          <details open={!!e.response && e.response.length < 800}><summary>Response</summary>{e.response ? <pre tabIndex={0}>{e.response}</pre> : <Unknown />}</details>
          <div><h3>Errors</h3>{e.errors.length ? <div className="scroll"><table><thead><tr><th>Code</th><th>Meaning</th><th>What the user sees</th></tr></thead><tbody>{e.errors.map((x) => <tr key={x.id}><td>{x.httpStatus}</td><td>{x.meaning}</td><td>{x.userSees ?? <Unknown />}</td></tr>)}</tbody></table></div> : <Unknown />}</div>
        </section>
        <div className="stack">
          <section id="curl" className="card"><h2>Try it with cURL</h2><CurlBox service={e.service.code} api={{ method: e.method, path: e.path, gatewayPath: e.gatewayPath, request: e.request }} /></section>
          <History entity="endpoints" id={id} />
        </div>
      </div>
    </>
  )
}

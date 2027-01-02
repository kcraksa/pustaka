import Link from 'next/link'
import { CurlBox } from './curl'
import type { TraceNode } from '@/modules/graph'
import { MARKER_KINDS, TRIGGERS } from '@/modules/kinds'

export type MarkerView = {
  id: number; label: string; description: string | null; kind: keyof typeof MARKER_KINDS; yes: string[]; no: string[]
  /** Aplikasinya memang tidak memakai role. */
  noRoles: boolean
  field: { validationText: string | null; requestName: string | null; column: { id: number; name: string; usedBy: { label: string; href: string }[] } | null } | null
  usages: { endpointId: number; triggerType: keyof typeof TRIGGERS; label: string; tech: string; service: string; serviceLabel: string; usedBy: { label: string; href: string }[]; errors: { httpStatus: number; meaning: string; userSees: string | null }[]; request: string | null; response: string | null }[]
}

const Unknown = () => <span className="quiet">Unknown</span>
const Links = ({ list }: { list: { label: string; href: string }[] }) => (list.length ? <>{list.slice(0, 12).map((u, i) => <span key={i}>{i > 0 && ', '}<Link href={u.href}>{u.label}</Link></span>)}{list.length > 12 && ` and ${list.length - 12} more`}</> : <span className="quiet">Nothing else</span>)

export function MarkerDetail({ m, traces }: { m: MarkerView; traces: Record<number, TraceNode> }) {
  return (
    <div className="stack">
      <p style={{ margin: 0 }}>{m.description ?? <Unknown />}</p>
      <dl>
        <dt>Type</dt><dd>{MARKER_KINDS[m.kind]}</dd>
        {!m.noRoles && <><dt>Who</dt><dd>{m.yes.join(', ') || <Unknown />}{m.no.length > 0 && <div className="quiet small">Not allowed: {m.no.join(', ')}</div>}</dd></>}
        {m.field && <>
          <dt>Validation</dt><dd>{m.field.validationText ?? <Unknown />}</dd>
          <dt>Sent as</dt><dd>{m.field.requestName ? <code>{m.field.requestName}</code> : <Unknown />}</dd>
          <dt>Saved in</dt><dd>{m.field.column ? <Link href={`/reference/columns/${m.field.column.id}`}><code>{m.field.column.name}</code></Link> : <Unknown />}</dd>
          {m.field.column && <><dt>Also used in</dt><dd><Links list={m.field.column.usedBy} /></dd></>}
        </>}
        {!m.usages.length && <><dt>API</dt><dd>{m.kind === 'field' ? 'None' : 'Not linked yet'}</dd></>}
      </dl>
      {m.usages.map((u, i) => {
        const own = traces[u.endpointId]?.children ?? []
        const rules = own.filter((c) => c.kind === 'rule'), data = own.filter((c) => c.kind === 'read' || c.kind === 'write'), fails = own.filter((c) => c.onFailure)
        return (
          <section key={i} className="marker-api"><h3><Link href={`/endpoints/${u.endpointId}`}>{u.label}</Link></h3><div className="api-path"><span className="method" data-method={u.tech.split(" ")[0]}>{u.tech.split(" ")[0]}</span><code>{u.tech.slice(u.tech.indexOf(" ")+1)}</code></div><dl>
            <dt>When</dt><dd>{TRIGGERS[u.triggerType]}</dd>
            <dt>Service</dt><dd>{u.serviceLabel}<br /><code>{u.service}</code></dd>
            <dt>Rules</dt><dd>{rules.length ? rules.map((r) => <div key={r.key}>{r.title}</div>) : <span className="quiet">None yet</span>}</dd>
            <dt>Data</dt><dd>{data.length ? data.map((d) => <div key={d.key}>{d.title} <code>{d.sub}</code></div>) : <Unknown />}</dd>
            <dt>If it fails</dt><dd>{fails.length || u.errors.length ? <>{fails.map((f) => <div key={f.key}>{f.description}: {f.onFailure}</div>)}{u.errors.map((e, n) => <div key={n}><code>{e.httpStatus}</code> {e.meaning}{e.userSees && `. The user sees: ${e.userSees}`}</div>)}</> : <Unknown />}</dd>
            <dt>Also used in</dt><dd><Links list={u.usedBy} /></dd>
            <dt>Content</dt><dd>
              <details><summary>Request</summary>{u.request ? <pre tabIndex={0}>{u.request}</pre> : <Unknown />}</details>
              <details><summary>Response</summary>{u.response ? <pre tabIndex={0}>{u.response}</pre> : <Unknown />}</details>
              <details><summary>cURL</summary><CurlBox service={u.service} api={{ method: u.tech.split(' ')[0], path: u.tech.slice(u.tech.indexOf(' ') + 1), request: u.request }} /></details>
            </dd>
          </dl></section>
        )
      })}
    </div>
  )
}

import Link from 'next/link'
import type { MarkerView } from './marker-detail'

const pretty = (s: string) => { try { return JSON.stringify(JSON.parse(s), null, 2) } catch { return s } }

/** Alamat, request, dan response satu API, terbuka tanpa perlu diklik. */
export function ApiBlock({ u }: { u: MarkerView['usages'][number] }) {
  const [method, ...path] = u.tech.split(' ')
  return (
    <div className="api">
      <div className="row"><span className={`verb ${method.toLowerCase()}`}>{method}</span><code>{path.join(' ')}</code><Link href={`/endpoints/${u.endpointId}`}>{u.label}</Link></div>
      {u.request || u.response ? <div className="io">
        {([['Request', u.request], ['Response', u.response]] as const).map(([title, body]) => <div key={title}><h4>{title}</h4>{body ? <pre tabIndex={0}>{pretty(body)}</pre> : <p className="quiet">Not filled in yet</p>}</div>)}
      </div> : <p className="io quiet">Request and response not filled in yet</p>}
    </div>
  )
}

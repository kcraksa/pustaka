import { ChevronLeft, Inbox, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { Fragment } from 'react'
import { db } from '@/lib/db'
import { flowStatus, type FlowStatus } from '@/modules/status'
import type { Usage } from '@/modules/usages'
import { fieldsOf, isKind } from '@/modules/kinds'
import { EMPTY_USAGE } from '@/modules/search'

export const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })
export const fmtTime = (d: Date) => d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })

const STATUS: Record<FlowStatus, [string, string]> = {
  Draft: ['', 'Not checked yet.'],
  'Frontend checked': [' info', 'Pages and buttons are correct.'],
  'Fully checked': [' ok', 'Pages, APIs, and data are correct.'],
  'Recheck needed': [' warn', 'Something changed since the last check.'],
}
export const StatusTag = ({ s }: { s: FlowStatus }) => <span className={`tag dot${STATUS[s][0]}`} title={STATUS[s][1]}>{s}</span>
export const StatusGuide = () => <dl>{(Object.keys(STATUS) as FlowStatus[]).map((s) => <Fragment key={s}><dt><StatusTag s={s} /></dt><dd>{STATUS[s][1]}</dd></Fragment>)}</dl>

export const Crumb = ({ href, children }: { href: string; children: string }) => <Link className="crumb" href={href}><ChevronLeft size={15} />{children}</Link>
export const Empty = ({ icon: Icon = Inbox, title, children, action }: { icon?: LucideIcon; title: string; children?: React.ReactNode; action?: React.ReactNode }) => (
  <div className="empty"><Icon size={30} strokeWidth={1.5} /><strong>{title}</strong>{children && <p>{children}</p>}{action && <div className="row">{action}</div>}</div>
)

export function Status({ flow }: { flow: Parameters<typeof flowStatus>[0] }) {
  const s = flowStatus(flow)
  return <StatusTag s={s} />
}

export function UsageTable({ usages, elsewhere = 0, empty = EMPTY_USAGE }: { usages: Usage[]; elsewhere?: number; empty?: string }) {
  const withRole = usages.some((u) => u.roles.length) // banyak aplikasi tidak memakai role
  return (
    <>
      {usages.length > 0 ? <div className="scroll"><table><thead><tr><th>Used by</th><th>How</th>{withRole && <th>Role</th>}<th>Flow</th></tr></thead><tbody>
        {usages.map((u, i) => <tr key={i}><td><Link href={u.href}>{u.label}</Link><br /><span className="quiet small">{u.kind === 'layar' ? `Page · ${u.appName}` : u.kind === 'service' ? `Service · ${u.service}` : ''}</span></td><td>{u.how}{u.maybe && <><br /><span className="tag warn">Maybe</span></>}</td>{withRole && <td>{u.roles.join(', ') || <span className="quiet">–</span>}</td>}<td>{u.flows.join(', ') || '–'}</td></tr>)}
      </tbody></table></div> : elsewhere === 0 && <p className="msg">{empty}</p>}
      {elsewhere > 0 && <p className="small" style={{ marginTop: '.6rem' }}>{elsewhere} more in other apps. Choose “All apps” on the left to see them.</p>}
    </>
  )
}

const ACTION: Record<string, string> = { create: 'created', update: 'edited', archive: 'archived', 'archive-planned': 'planned to archive', restore: 'restored', upload: 'added a screenshot to', publish: 'published a new screenshot of', check: 'checked', trace: 'edited the steps of', 'missing-in-import': 'marked as not in the imported file:', access: 'changed the access of' }
export const actionText = (a: string) => ACTION[a] ?? a

const SKIP = new Set(['version', 'id', 'updatedAt'])
function changes(before: unknown, after: unknown) {
  const b = (before ?? {}) as Record<string, unknown>, a = (after ?? {}) as Record<string, unknown>
  const text = (v: unknown) => { const s = v == null || v === '' ? 'empty' : typeof v === 'string' ? v : JSON.stringify(v, null, 1); return s.length > 1500 ? `${s.slice(0, 1500)}…` : s }
  return [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => !SKIP.has(k) && JSON.stringify(b[k]) !== JSON.stringify(a[k])).map((k) => ({ k, from: text(b[k]), to: text(a[k]) }))
}

export async function History({ entity, id }: { entity: string; id: number }) {
  const logs = await db.auditLog.findMany({ where: { entity, entityId: id }, include: { user: { select: { name: true } } }, orderBy: { id: 'desc' }, take: 20 })
  return (
    <section className="card"><h2>History</h2>
      {!logs.length && <p className="quiet">No changes yet.</p>}
      <ul className="plain">{logs.map((l) => {
        const diff = l.before ? changes(l.before, l.after) : []
        return <li key={l.id}><span className="small">{l.user.name} {actionText(l.action).replace(/( to| of|:)$/, '')}, {fmtTime(l.createdAt)}</span>
          {diff.length > 0 && <details className="small"><summary>{diff.length} {diff.length === 1 ? 'change' : 'changes'}</summary>{diff.map((d) => <div key={d.k}><strong>{(isKind(entity) && fieldsOf(entity).find((f) => f.name === d.k)?.label) || d.k}</strong><pre tabIndex={0}>{`- ${d.from}\n+ ${d.to}`}</pre></div>)}</details>}</li>
      })}</ul>
    </section>
  )
}

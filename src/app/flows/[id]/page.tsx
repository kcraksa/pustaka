import type { Metadata } from 'next'
import { Pencil } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Crumb, fmt, History, Status } from '@/components/bits'
import { CheckButton } from '@/components/check'
import { FlowView, type StepView } from '@/components/flow-view'
import { ArchiveButton, Menu } from '@/components/ui'
import { canCheck, canEditApp } from '@/lib/access'
import { db } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { pageUser } from '@/lib/session'
import { flowDetail } from '@/modules/flows'
import { loadGraph } from '@/modules/graph'
import { markerViews } from '@/modules/marker-view'

type P = { params: Promise<{ id: string }> }
export const metadata: Metadata = { title: 'Flow' }

export default async function Page({ params }: P) {
  const user = await pageUser()
  const f = await flowDetail(Number((await params).id) || 0).catch((e) => { if (e instanceof AppError) notFound(); throw e })
  const g = await loadGraph(db)
  const { views, traces } = await markerViews(g, f.steps.flatMap((s) => s.screen.markers))
  const steps = f.steps.map((s, i): StepView => {
    const v = s.screen.versions[0]
    const picked = new Set(s.markers.map((m) => m.markerId))
    const ordered = picked.size ? s.markers.flatMap(x => s.screen.markers.filter(m => m.id === x.markerId)) : s.screen.markers
    return {
      id: s.id, seq: s.seq, name: s.label ?? s.screen.name, screenId: s.screenId, canEdit: canEditApp(user, s.screen.appId), screenName: s.screen.name, route: s.screen.route, app: s.screen.app.name,
      switched: s.screen.appId !== (f.steps[i - 1]?.screen.appId ?? f.appId), version: v ? { id: v.id, width: v.width, height: v.height } : null, branches: s.branches,
      markerIds: ordered.map(m=>m.id),
      states: s.screen.states.map(({ id, name, note, width, height }) => ({ id, name, note, width, height })),
      marks: s.screen.markers.filter((m) => !picked.size || picked.has(m.id)).flatMap((m) => { const p = m.positions.find((p) => p.screenVersionId === v?.id); return p ? [{ id: m.id, n: 0, label: m.label, shape: m.shape, x: p.x, y: p.y, w: p.w, h: p.h, notFound: p.notFound }] : [] }).map((m, n) => ({ ...m, n: n + 1 })),
    }
  })
  const yes = f.roles.filter((r) => r.access === 'yes').map((r) => r.role.name)
  const flowNo = f.roles.filter((r) => r.access === 'no').map((r) => r.role.name)
  const roles = [...new Set([...yes, ...flowNo, ...Object.values(views).flatMap((v) => [...v.yes, ...v.no])])].sort()
  const checked = f.feCheckedAt ? `Frontend checked ${fmt(f.feCheckedAt)}${f.beCheckedAt ? `, backend ${fmt(f.beCheckedAt)}` : ''}` : 'Not checked yet'
  const sides = (['FE', 'BE'] as const).filter((s) => canCheck(user, f.appId, s))
  const active = f.status === 'active'
  return (
    <>
      <div className="head doc-title">
        <div>
          <Crumb href="/flows">Flows</Crumb>
          <div className="row"><h1>{f.name}</h1><Status flow={f} />{!active && <span className="tag warn">Archived: {f.archivedReason}</span>}</div>
          {f.goal && <p>{f.goal}</p>}
          <p className="small quiet">{f.app.name}{f.module && ` · ${f.module.name}`}{yes.length > 0 && ` · Used by ${yes.join(', ')}`}{f.startCondition && <><br />Starts: {f.startCondition}</>}{f.endCondition && <><br />Ends: {f.endCondition}</>}</p>
        </div>
        <div className="row">
          {active && canEditApp(user, f.appId) && <Link className="btn primary" href={`/flows/${f.id}/edit`}><Pencil size={15} />Edit flow</Link>}
          {active && sides.length > 0 && f.steps.length > 0 && <CheckButton flowId={f.id} sides={sides} />}
          {!active && user.isAdmin && <ArchiveButton kind="flows" id={f.id} version={f.version} archived />}
          <Menu><a href={`/api/export/flows/${f.id}?format=md`}>Export as Markdown</a><a href={`/api/export/flows/${f.id}?format=csv`}>Export as CSV</a>{active && user.isAdmin && <ArchiveButton kind="flows" id={f.id} version={f.version} />}</Menu>
        </div>
      </div>
      {(f.feStale || f.beStale) && f.feCheckedAt && <p className="msg">Something changed since the last check. Check again: {[f.feStale && 'frontend', f.beStale && 'backend'].filter(Boolean).join(' and ')}.</p>}
      <FlowView flowId={f.id} steps={steps} views={views} traces={traces} roles={roles} flowNo={flowNo} checked={checked} />
      <div className="cols">
        <section className="card"><h2>Checks</h2>{f.checks.length ? <ul className="plain">{f.checks.map((c) => <li key={c.id}><strong>{c.side === 'FE' ? 'Frontend' : 'Backend'}</strong> checked by {c.user.name}, {fmt(c.checkedAt)}. Source: {c.source}{c.note && <><br /><span className="quiet">{c.note}</span></>}</li>)}</ul> : <p className="quiet">Not checked yet.</p>}</section>
        <History entity="flows" id={f.id} />
      </div>
    </>
  )
}

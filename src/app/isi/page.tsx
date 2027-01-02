import { AppWindow, ArrowRight, Route } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Empty } from '@/components/bits'
import { NewScreen, Steps } from '@/components/fill'
import { FlowEditor } from '@/components/flow-editor'
import { EntityButton } from '@/components/form'
import { ImportPustaka } from '@/components/import-pustaka'
import { ImportOpenApi } from '@/components/import-openapi'
import { ScreenEditor } from '@/components/screen-editor'
import { canEditApp } from '@/lib/access'
import { db } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { pageUser, selectedApp } from '@/lib/session'
import { flowDraft } from '@/modules/flow-draft'
import { flowDetail } from '@/modules/flows'
import { unfinished } from '@/modules/progress'
import { screenPage } from '@/modules/screen-page'

export const metadata = { title: 'Add page' }
const TITLES = ['App', 'Page', 'Screenshot', 'Buttons', 'Flow']

/** Satu jalur dari aplikasi sampai flow. Setiap langkah langsung tersimpan, jadi boleh berhenti kapan saja. */
export default async function Page({ searchParams }: { searchParams: Promise<{ app?: string; screen?: string; step?: string; flow?: string; url?: string }> }) {
  const user = await pageUser()
  const q = await searchParams
  const mine = (await db.app.findMany({ where: { status: 'active' }, orderBy: { name: 'asc' } })).filter((a) => canEditApp(user, a.id))
  const newApp = user.isAdmin && <EntityButton kind="apps" label="New app" goTo="/isi?app=:id" primary={!mine.length} />
  if (!mine.length) return <>
    <div className="head"><div><h1>Add page</h1></div></div>
    <div className="card"><Empty icon={AppWindow} title={user.isAdmin ? 'Add an app first' : 'You can’t edit yet'} action={newApp}>{!user.isAdmin && 'Ask an admin to make you an editor.'}</Empty></div>
  </>

  const data = q.screen ? await screenPage(Number(q.screen) || 0, user) : null
  if (q.screen && !data) notFound()
  if (data && !data.editor.canEdit) return <p className="msg">You can’t edit this page. <Link href={`/screens/${data.s.id}`}>View it</Link></p>
  const wanted = data?.s.appId ?? (Number(q.app) || (await selectedApp()) || (mine.length === 1 ? mine[0].id : 0))
  const app = q.step === 'app' ? undefined : mine.find((a) => a.id === wanted)
  const s = data?.s, here = `/isi?screen=${s?.id}`, hasShot = !!s?.versions.length
  const at = !app ? 0 : !s ? 1 : !hasShot || q.step === 'shot' ? 2 : q.step === 'flow' ? 4 : q.step === 'done' ? 5 : 3
  const shotIds = new Set(s?.versions.filter((v) => v.state !== 'old').map((v) => v.id))
  const placed = data?.active.filter((m) => m.positions.some((p) => shotIds.has(p.screenVersionId))).length ?? 0, noted = data?.active.length ?? 0
  const inFlows = s ? [...data!.g.flows.values()].filter((f) => f.steps.some((x) => x.screenId === s.id)) : []
  const steps = <Steps at={at} items={[
    { title: TITLES[0], value: app?.name, href: '/isi?step=app', done: !!app },
    { title: TITLES[1], value: s?.name, href: app && `/isi?app=${app.id}`, done: !!s },
    { title: TITLES[2], value: hasShot ? 'Done' : undefined, href: s && `${here}&step=shot`, done: hasShot },
    { title: TITLES[3], value: !noted ? undefined : placed < noted ? `${placed} of ${noted} placed` : `${noted} marked`, href: hasShot ? here : undefined, done: noted > 0 && placed === noted },
    { title: TITLES[4], href: hasShot ? `${here}&step=flow` : undefined, done: inFlows.length > 0 },
  ]} />
  const frame = (title: string, text: React.ReactNode, body: React.ReactNode, action?: React.ReactNode) => <>{steps}<div className="head"><div><h1>{title}</h1>{text && <p className="quiet">{text}</p>}</div>{action && <div className="row">{action}</div>}</div>{body}</>

  if (!app) return frame('Which app?', '',
    <div className="grid">{mine.map((a) => <Link key={a.id} href={`/isi?app=${a.id}`} className="card ask"><AppWindow size={20} strokeWidth={1.8} /><strong>{a.name}</strong><span>{a.baseUrl ?? 'No staging address yet'}</span></Link>)}</div>, newApp)

  if (!data || !s) {
    const todo = await unfinished([app.id])
    return frame('Which page?', '', <div className="cols">
      <section className="card"><h2>New page</h2><NewScreen key={app.id} app={{ id: app.id, version: app.version, name: app.name, code: app.code, baseUrl: app.baseUrl, repoUrl: app.repoUrl }} isAdmin={user.isAdmin} /></section>
      <section className="card"><h2>Unfinished pages</h2>{todo.length ? <ul className="plain">{todo.map((t) => <li key={t.id}><Link href={t.href}>{t.name}</Link><br /><span className="small quiet">{t.text}</span></li>)}</ul> : <p className="quiet" style={{ margin: 0 }}>None.</p>}</section>
    </div>, <><Link className="btn" href="/recordings">Record a flow</Link><ImportPustaka app={{ id: app.id, name: app.name }} /></>)
  }

  if (at === 2 || at === 3) return frame(
    at === 2 ? `Take a screenshot of ${s.name}` : `Mark the buttons on ${s.name}`,
    at === 2 ? '' : 'Pick the ones that matter, then link the API each one calls.',
    <ScreenEditor key={`${s.id}-${at}`} {...data.editor} guide={at === 2 ? 'shot' : 'marks'} url={q.url} />,
    at === 3 && <><ImportOpenApi /><Link className={`btn${data.active.length ? ' primary' : ''}`} href={`${here}&step=flow`}>{data.active.length ? 'Next: add to a flow' : 'Skip to flow'}<ArrowRight size={16} /></Link></>)

  if (at === 5) {
    const apis = [...new Set(data.active.flatMap((m) => m.usages.map((u) => u.endpointId)))].map((id) => data.g.endpoints.get(id)).filter((e) => !!e)
    const blank = apis.filter((e) => !data.traces[e.id]?.root.children.length)
    const missing = [!data.active.length && 'buttons are not marked', !inFlows.length && 'not in a flow'].filter(Boolean).join(', ')
    return frame(missing ? `${s.name} is saved, not finished` : `${s.name} is done`, missing ? `Still missing: ${missing}. Continue any time from Home.` : '', <div className="cols">
      <section className="card stack"><h2 style={{ margin: 0 }}>Next</h2><div className="row"><Link className="btn primary" href={`/isi?app=${app.id}`}>Add another page</Link>{inFlows.slice(0, 3).map((f) => <Link key={f.id} className="btn" href={`/flows/${f.id}`}>View {f.name}</Link>)}</div></section>
      <section className="card"><h2>Can wait</h2>{blank.length ? <><p className="quiet small">These APIs have no steps yet.</p><ul className="plain">{blank.map((e) => <li key={e.id}><Link href={`/endpoints/${e.id}`}>{e.label}</Link> <code className="quiet">{e.method} {e.path}</code></li>)}</ul></> : <p className="quiet" style={{ margin: 0 }}>{apis.length ? 'Nothing left to do.' : 'No APIs linked to this page.'}</p>}</section>
    </div>)
  }

  if (q.flow) {
    const f = await flowDetail(Number(q.flow) || 0).catch((e) => { if (e instanceof AppError) notFound(); throw e })
    if (!canEditApp(user, f.appId) || f.status === 'archived') notFound()
    const roles = await db.appRole.findMany({ where: { appId: f.appId, status: 'active' }, select: { id: true, name: true }, orderBy: { id: 'asc' } })
    return frame(f.name, <>{s.name} was added as the last step.</>,
      <FlowEditor key={`${f.id}-${f.version}`} roles={roles} draft={flowDraft(f, s.id)} doneHref={`${here}&step=done`} cancelHref={`${here}&step=flow`} />)
  }
  const flows = await db.flow.findMany({ where: { appId: app.id, status: 'active' }, include: { _count: { select: { steps: true } } }, orderBy: { name: 'asc' } })
  const add = <EntityButton kind="flows" label="New flow" initial={{ appId: app.id }} goTo={`${here}&step=flow&flow=:id`} primary={!flows.length} />
  return frame('Which flow uses this page?', 'A flow is the pages a user goes through to finish one task.', <>
    {inFlows.length > 0 && <p className="msg ok">Already in {inFlows.map((f) => f.name).join(', ')}. <Link href={`${here}&step=done`}>Finish</Link></p>}
    {flows.length ? <div className="grid">{flows.map((f) => <Link key={f.id} href={`${here}&step=flow&flow=${f.id}`} className="card ask"><Route size={20} strokeWidth={1.8} /><strong>{f.name}</strong><span>{f._count.steps} {f._count.steps === 1 ? 'step' : 'steps'}{inFlows.some((x) => x.id === f.id) && ', includes this page'}</span></Link>)}</div> : <div className="card"><Empty icon={Route} title="No flows in this app yet" action={add}>This page becomes the first step.</Empty></div>}
    {!inFlows.length && <p style={{ margin: 0 }}><Link href={`${here}&step=done`}>Skip for now</Link></p>}
  </>, flows.length > 0 && add)
}

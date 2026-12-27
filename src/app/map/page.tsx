import { Filter, Filters } from '@/components/nav'
import { MapView } from '@/components/map-view'
import { db } from '@/lib/db'
import { pageUser, selectedApp } from '@/lib/session'
import { loadGraph } from '@/modules/graph'
import { systemMap } from '@/modules/views'

export const metadata = { title: 'System map' }
export default async function Page({ searchParams }: { searchParams: Promise<{ flow?: string; module?: string; service?: string }> }) {
  await pageUser()
  const q = await searchParams
  const app = await selectedApp()
  const [g, modules] = await Promise.all([loadGraph(db), db.module.findMany({ where: { status: 'active', ...(app && { appId: app }) }, include: { app: true }, orderBy: { name: 'asc' } })])
  const f = { app, flow: Number(q.flow) || undefined, module: Number(q.module) || undefined, service: Number(q.service) || undefined }
  const pick = (name: 'flow' | 'module' | 'service', label: string, opts: [number, string][]) => opts.length > 0 && <Filter name={name} label={label} value={q[name]} options={opts} />
  return <>
    <div className="head"><h1>System map</h1></div>
    <Filters>{pick('flow', 'Flow', [...g.flows.values()].filter((x) => !app || x.appId === app).map((x) => [x.id, x.name]))}{pick('module', 'Module', modules.map((m) => [m.id, app ? m.name : `${m.app.name} · ${m.name}`]))}{pick('service', 'Service', [...g.services.values()].map((s) => [s.id, s.code]))}</Filters>
    <MapView key={JSON.stringify(f)} map={systemMap(g, f)} />
  </>
}

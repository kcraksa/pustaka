'use client'
import Link from 'next/link'
import { useState } from 'react'
import type { SystemMap } from '@/modules/views'
import { Diagram } from './diagram'

export function MapView({ map }: { map: SystemMap }) {
  const [pick, setPick] = useState<string>()
  const name = (id: string) => map.nodes.find((n) => n.id === id)?.sub.replace('App', '') || map.nodes.find((n) => n.id === id)?.label
  const edge = map.edges.find((e) => e.id === pick)
  const node = map.nodes.find((n) => n.id === pick)
  const near = node ? map.edges.filter((e) => e.from === node.id || e.to === node.id) : []
  const list = edge ? [edge] : near
  return (
    <div className="cols">
      <div className="panel"><Diagram
        label="System map" selected={pick} onSelect={setPick} onEdge={setPick}
        nodes={map.nodes.map((n) => ({ id: n.id, tone: n.type === 'app' ? 'screen' : 'api', kind: n.type === 'app' ? 'App' : 'Service', title: n.label, sub: n.type === 'app' ? undefined : n.sub, first: n.type === 'app' }))}
        edges={map.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, dashed: e.type === 'event', label: `${e.items.length} ${e.type === 'event' ? 'event' : 'API'}${e.items.length === 1 ? '' : 's'}` }))}
      /></div>
      <aside className="card" aria-live="polite">
        <p className="small quiet">Solid line: API. Dashed line: event.</p>
        {!list.length && <p>{node ? 'No connections yet.' : 'Click a line or box to see the details.'}</p>}
        {node?.href && <p><Link href={node.href}>Open {node.label}</Link></p>}
        {list.map((e) => <div key={e.id} style={{ marginBottom: '.75rem' }}><h3>{name(e.from)} {e.type === 'event' ? 'sends to' : 'calls'} {name(e.to)}</h3><ul className="path">{e.items.map((i) => <li key={i.label}><Link href={i.href}><code>{i.label}</code></Link></li>)}</ul></div>)}
      </aside>
    </div>
  )
}

'use client'
import Link from 'next/link'
import { useState } from 'react'
import { ListTree, Workflow } from 'lucide-react'
import type { Trace, TraceNode } from '@/modules/graph'
import { type DEdge, Diagram, type DNode } from './diagram'

export const KIND: Record<TraceNode['kind'], string> = { endpoint: 'API', consumer: 'Event receiver', rule: 'Rule', read: 'Read table', write: 'Write table', event: 'Send event', external: 'External system' }
export const TONE: Record<TraceNode['kind'], string> = { endpoint: 'api', consumer: 'event', rule: 'rule', read: 'data', write: 'data', event: 'event', external: 'other' }
export const STOP = { seen: 'Already shown above', depth: 'Cut off here' }

export type TraceItem = { id: string; from?: { title: string; sub: string }; lit?: boolean; trace: Trace }

/** Layar yang sama digambar sekali, begitu juga API yang dipanggil dari beberapa tombol. */
export function flatten(items: TraceItem[]) {
  const nodes = new Map<string, DNode>(), edges = new Map<string, DEdge>(), byKey = new Map<string, TraceNode>()
  const sources = new Map<string, string>(), roots = new Map<string, string>()
  const link = (from: string, to: string, dashed?: boolean) => edges.set(`${from}>${to}`, { id: `${from}>${to}`, from, to, dashed })
  // Kotak gabungan ikut menyala kalau salah satu asalnya sedang dipilih.
  const put = (n: DNode) => nodes.set(n.id, { ...n, lit: n.lit || nodes.get(n.id)?.lit })
  for (const it of items) {
    const owner = roots.get(it.trace.root.key) ?? it.id
    roots.set(it.trace.root.key, owner)
    const walk = (n: TraceNode, parent?: string) => {
      const id = `${owner}${n.key}`
      byKey.set(id, n).set(`${it.id}${n.key}`, n) // tautan lama memakai id sebelum digabung
      put({ id, tone: TONE[n.kind], kind: KIND[n.kind] + (n.kind === 'endpoint' && n.service ? ` · ${n.service}` : ''), title: n.title, sub: n.kind === 'rule' || n.kind === 'external' ? undefined : n.sub, behind: n.behind, lit: it.lit, note: n.stop && STOP[n.stop] })
      if (parent) link(parent, id, n.behind)
      n.children.forEach((c) => walk(c, id))
    }
    let from: string | undefined
    if (it.from) {
      const same = JSON.stringify(it.from)
      from = sources.get(same) ?? it.id
      sources.set(same, from)
      put({ id: from, tone: 'screen', kind: 'Page', title: it.from.title, sub: it.from.sub, lit: it.lit })
    }
    walk(it.trace.root, from)
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()], byKey }
}

/** Accessible linear view preserves the graph hierarchy without forcing readers to zoom a diagram. */
export function TraceView({ items, selected, onSelect, initialMode = "list" }: { items: TraceItem[]; selected?: string; onSelect: (id: string) => void; initialMode?: "list" | "diagram" }) {
  const [mode,setMode]=useState<'list'|'diagram'>(initialMode)
  const { nodes, edges } = flatten(items)
  const render=(n:TraceNode,owner:string,depth=0):React.ReactNode=>{
    const id=`${owner}${n.key}`
    return <li key={id} className="trace-list-node" data-tone={TONE[n.kind]}><button type="button" className="trace-list-row" aria-pressed={selected===id} onClick={()=>onSelect(id)}><span className="trace-dot"/><span className="trace-list-text"><span className="trace-list-kind">{KIND[n.kind]}{n.service?` · ${n.service}`:''}{n.behind?' · Background':''}</span><strong>{n.title}</strong>{n.sub&&n.sub!=='Rule'&&n.sub!=='External system'&&n.sub!==n.title&&<code>{n.sub}</code>}{n.stop&&<small>{STOP[n.stop]}</small>}</span><span className="trace-expand">Details</span></button>{selected===id&&<div className="trace-inline-detail"><NodeDetail n={n}/></div>}{n.children.length>0&&<ol className={depth<5?'trace-children':'trace-children flat'}>{n.children.map(c=>render(c,owner,depth+1))}</ol>}</li>
  }
  return <>
    <div className="reader-trace-toolbar"><div className="row" aria-label="Trace view"><button className={mode==='list'?'trace-mode active':'trace-mode'} type="button" aria-pressed={mode==='list'} onClick={()=>setMode('list')}><ListTree size={16}/>Sequence</button><button className={mode==='diagram'?'trace-mode active':'trace-mode'} type="button" aria-pressed={mode==='diagram'} onClick={()=>setMode('diagram')}><Workflow size={16}/>Diagram</button></div><span className="quiet small">{nodes.length} linked nodes</span></div>
    {items.some(i=>i.trace.truncated)&&<p className="msg" style={{margin:'.75rem'}}>Too long to show in full.</p>}
    {mode==='list'?<div className="trace-sequence">{items.map(it=><section key={it.id} className="trace-source">{it.from&&<button type="button" className="trace-source-label" onClick={()=>onSelect(it.id)}>{it.from.title}<span className="quiet small">{it.from.sub}</span></button>}<ol>{render(it.trace.root,it.id)}</ol></section>)}</div>:<><div className="legend">{[['screen','Page'],['api','API'],['rule','Rule'],['data','Table'],['event','Event']].filter(([t])=>nodes.some(n=>n.tone===t)).map(([t,l])=><span key={t} data-tone={t}><i/>{l}</span>)}{nodes.some(n=>n.behind)&&<span><i className="line"/>Background: the user does not wait</span>}</div><Diagram nodes={nodes} edges={edges} selected={selected} onSelect={onSelect} label="Behind the scenes"/></>}
  </>
}

export function NodeDetail({ n }: { n: TraceNode }) {
  const needsFailure = n.kind !== 'rule' && n.kind !== 'consumer' && n.description !== undefined
  return (
    <dl>
      <dt>Type</dt><dd>{KIND[n.kind]}</dd>
      <dt>Name</dt><dd>{n.title}</dd>
      {n.sub !== 'Rule' && n.sub !== 'External system' && <><dt>Code</dt><dd><code>{n.sub}</code></dd></>}
      {n.service && <><dt>Service</dt><dd><code>{n.service}</code></dd></>}
      {n.description && n.description !== n.title && <><dt>Step</dt><dd>{n.description}</dd></>}
      {n.behind && <><dt>Runs</dt><dd>In the background</dd></>}
      {needsFailure && <><dt>If it fails</dt><dd>{n.onFailure ?? <span className="quiet">Unknown</span>}</dd></>}
      {n.stop && <><dt>Note</dt><dd>{STOP[n.stop]}</dd></>}
      {n.href && <><dt></dt><dd><Link href={n.href}>Open</Link></dd></>}
    </dl>
  )
}

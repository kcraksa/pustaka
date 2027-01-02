'use client'
import { ArrowLeft, ArrowRight, ChevronDown, Maximize2, Minimize2, Monitor, Pencil, ListTree, Plug, ZoomIn, ZoomOut } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import type { Trace, TraceNode } from '@/modules/graph'
import { ApiBlock } from './api-block'
import { ScreenStates, type ScreenStateView } from './screen-states'
import { MARKER_KINDS } from '@/modules/kinds'
import { MarkerDetail, type MarkerView } from './marker-detail'
import { Shot, type Mark } from './shot'
import { flatten, KIND, NodeDetail, STOP, TONE, TraceView, type TraceItem } from './trace-view'

export type StepView = {
  id: number; seq: number; name: string; screenId: number; canEdit: boolean; screenName: string; route: string; app: string; switched: boolean
  version: { id: number; width: number; height: number } | null
  marks: Mark[]; markerIds: number[]; states: ScreenStateView[]
  branches: { id: number; conditionText: string; resultText: string | null; toStepId: number | null }[]
}
export type FlowViewProps = { flowId: number; steps: StepView[]; views: Record<number, MarkerView>; traces: Record<number, Trace>; roles: string[]; flowNo: string[]; checked: string }

/** Jejak sebagai urutan kalimat: label jenis di kiri, apa yang terjadi di kanan. */
function Happens({ n, behind }: { n: TraceNode; behind?: boolean }) {
  const text = n.kind === 'rule' || n.kind === 'consumer' ? n.title : n.description || n.title
  return (
    <li>
      <span className="kind" data-tone={TONE[n.kind]}>{KIND[n.kind]}</span>
      <div>
        {text}{n.behind && !behind && <span className="quiet"> (in the background)</span>}
        {n.onFailure && <div className="fail">If it fails: {n.onFailure}</div>}
        {n.stop && <div className="quiet">{STOP[n.stop]}</div>}
        {n.children.length > 0 && <ol>{n.children.map((c) => <Happens key={c.key} n={c} behind={n.behind} />)}</ol>}
      </div>
    </li>
  )
}

export function FlowView({ flowId, steps, views, traces, roles, flowNo, checked }: FlowViewProps) {
  const q = useSearchParams()
  const [full, setFull] = useState(false)
  const [zoom, setZoom] = useState(false)
  const [allApis, setAllApis] = useState(false)
  const [stepListOpen, setStepListOpen] = useState(false)
  const go = (next: Record<string, string | undefined>) => {
    const p = new URLSearchParams(q)
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k)
    window.history.replaceState(null, '', `?${p}`)
  }
  const step = steps.find(s => s.id === Number(q.get('step'))) ?? steps[0]
  if (!step) return <p className="msg">No steps yet. Click Edit flow to add them.</p>
  const all=q.get('view')==='all'
  const idx=steps.indexOf(step)
  const role = q.get('role') ?? ''
  const blocked = (id: number) => !!role && (flowNo.includes(role) || !!views[id]?.no.includes(role))
  const stepBlocked = (s: StepView) => !!role && (flowNo.includes(role) || (s.markerIds.length > 0 && s.markerIds.every(blocked)))
  const marks = step.marks.map(m => ({...m,dim:blocked(m.id)}))
  // A marker is documentation even before a screenshot exists or its position has been assigned.
  const entries = step.markerIds.flatMap(id => views[id]?[{id,view:views[id],mark:marks.find(m=>m.id===id)}]:[])
  const marker = entries.find(m=>m.id===Number(q.get('marker'))) ?? entries[0]
  const items:TraceItem[]=entries.flatMap(m=>m.view.usages.filter(u=>traces[u.endpointId]).map((u,i)=>({id:`m${m.id}.${i}`,from:{title:`${m.mark?`${m.mark.n}. `:''}${m.view.label}`,sub:step.screenName},lit:m.id===marker?.id,trace:traces[u.endpointId]})))
  const nodeId=q.get('node')??undefined
  const node=nodeId?flatten(items).byKey.get(nodeId):undefined
  // Keep the graph selectable by old shared links, including links outside the selected marker.
  const visibleItems=allApis||!marker||nodeId&&!items.filter(i=>i.lit).some(i=>flatten([i]).byKey.has(nodeId))?items:items.filter(i=>i.lit)
  const selectMarker=(id:number)=>{setAllApis(false);go({view:undefined,step:String(step.id),marker:String(id),node:undefined})}
  const selectStep=(id:number)=>{setZoom(false);setAllApis(false);setStepListOpen(false);go({view:undefined,step:String(id),marker:undefined,node:undefined})}
  const selectNode=(id:string)=>{const m=id.match(/^m(\d+)\.\d+$/);if(m)selectMarker(Number(m[1]));else go({step:String(step.id),node:id})}
  const apiCount=new Set(entries.flatMap(m=>m.view.usages.map(u=>u.endpointId))).size
  return <>
    <div className="reader-toolbar"><div className="row"><ListTree size={17}/><strong>Walkthrough</strong><span className="quiet small">{all?steps.length:idx+1} {all?"steps":`of ${steps.length} steps`}</span><button type="button" aria-pressed={all} onClick={()=>go({view:all?undefined:"all",marker:undefined,node:undefined})}>{all?"Step by step":"End to end"}</button></div>{roles.length>0&&<label className="row small"><span>View as</span><select value={role} onChange={e=>go({role:e.target.value||undefined})}><option value="">Everyone</option>{roles.map(r=><option key={r}>{r}</option>)}</select>{role&&<span className="quiet">Faded = not allowed.</span>}</label>}</div>
    <div className="reader-grid">
      <aside className="reader-toc">
        <button type="button" className="reader-toc-toggle" aria-expanded={stepListOpen} onClick={()=>setStepListOpen(v=>!v)}>Steps <span>{idx+1}/{steps.length}</span><ChevronDown size={16}/></button>
        <div className={`reader-toc-body${stepListOpen?' expanded':''}`}><h2>Steps <span className="quiet small">{steps.length}</span></h2><progress value={idx+1} max={steps.length} aria-label="Position in flow"/>
          <ol className="steps reader-steps">{steps.map(s=><li key={s.id}>
            <button type="button" aria-label={`${s.seq}. ${s.name}${s.switched?`, in ${s.app}`:''}`} aria-current={!all&&s.id===step.id?'step':undefined} className={stepBlocked(s)?'dim':undefined} onClick={()=>selectStep(s.id)}><span className="num">{s.seq}</span><span className="reader-step-text">{s.name}{s.name!==s.screenName&&<small>{s.screenName}</small>}{s.switched&&<small>{s.app}</small>}</span></button>
            {s.branches.map(b=>{const to=steps.find(x=>x.id===b.toStepId);return <div key={b.id} className="branch"><span className="quiet">If {b.conditionText}:</span> {to&&to.id!==s.id?<button className="link" type="button" onClick={()=>selectStep(to.id)}>go to step {to.seq}</button>:null}{to&&to.id!==s.id&&b.resultText&&', '}{b.resultText??(to?(to.id===s.id?'stay here':''):'end')}</div>})}
          </li>)}</ol>
        </div>
      </aside>
      <div className="reader-content">
        {all ? steps.map(s=> <section key={s.id} className="reader-sheet" aria-label={`Step ${s.seq}`}>
          <header className="reader-step-head"><div><div className="quiet small">Step {s.seq} · {s.app}</div><h2>{s.name}</h2><Link href={`/screens/${s.screenId}?flow=${flowId}`}>{s.screenName}</Link></div><button type="button" onClick={()=>selectStep(s.id)}>Open step <ArrowRight size={14}/></button></header>
          {s.branches.length>0&&<div className="reader-conditions">{s.branches.map(b=> <div key={b.id}><strong>If {b.conditionText}</strong><span>{b.resultText??(steps.find(t=>t.id===b.toStepId)?.name??'End flow')}</span></div>)}</div>}
          <div className="read-body" style={{padding:'1rem'}}>
            <div className="read-shot"><ScreenStates states={s.states} screenName={s.screenName}>{s.version?<Shot versionId={s.version.id} width={s.version.width} height={s.version.height} alt={`Screenshot ${s.screenName}`} marks={s.marks.map(m=>({...m,dim:blocked(m.id)}))} onSelect={id=>go({view:undefined,step:String(s.id),marker:String(id),node:undefined})}/>:<p className="quiet">No screenshot yet.</p>}</ScreenStates></div>
            <ul className="elements">{s.markerIds.flatMap(id=>{const v=views[id];if(!v)return [];const mark=s.marks.find(m=>m.id===id);return [<li key={id}><h3><button type="button" onClick={()=>go({view:undefined,step:String(s.id),marker:String(id),node:undefined})}><span className="num">{mark?.n??'–'}</span>{v.label}</button>{blocked(id)&&<span className="tag warn">Not allowed</span>}</h3>{v.description&&<p>{v.description}</p>}{v.field?.validationText&&<p className="rule-box"><strong>Validation:</strong> {v.field.validationText}</p>}{!v.noRoles&&v.yes.length+v.no.length>0&&<p><strong>Who:</strong> {v.yes.join(', ')||'Unknown'}{v.no.length>0&&<span className="quiet"> · Not allowed: {v.no.join(', ')}</span>}</p>}{v.usages.map((u,i)=>{const after=traces[u.endpointId]?.root.children??[];return <div key={i} className="stack"><ApiBlock u={u}/>{after.length>0&&<div><h4>What happens</h4><ol className="happens">{after.map(c=><Happens key={c.key} n={c}/>)}</ol></div>}{u.errors.length>0&&<div><h4>Error messages</h4><ul className="errors">{u.errors.map((e,n)=><li key={n}><code>{e.httpStatus}</code><span>{e.userSees??e.meaning}</span></li>)}</ul></div>}</div>})}<details><summary>Technical details</summary><MarkerDetail m={v} traces={Object.fromEntries(Object.entries(traces).map(([k,t])=>[k,t.root]))}/></details></li>]})}</ul>
          </div>
        </section>) : <>
        <section className="reader-sheet">
          <header className="reader-step-head"><div><div className="quiet small">Step {step.seq} · {step.app}</div><h2>{step.name}</h2><div className="row small"><Link href={`/screens/${step.screenId}?flow=${flowId}`}>{step.screenName}</Link><code className="quiet">{step.route}</code></div></div><div className="row"><span className="tag">{entries.length} markers</span><span className="tag info">{apiCount} APIs</span>{step.canEdit&&<Link className="btn" href={`/screens/${step.screenId}?edit=1&flow=${flowId}`}><Pencil size={14}/>Edit page</Link>}</div></header>
          {step.branches.length>0&&<div className="reader-conditions">{step.branches.map(b=>{const to=steps.find(s=>s.id===b.toStepId);return <div key={b.id}><strong>If {b.conditionText}</strong><span>{b.resultText??(to?(to.id===step.id?'Stay here':`Go to ${to.name}`):'End flow')}{to&&to.id!==step.id&&<button className="link" type="button" onClick={()=>selectStep(to.id)}> · Step {to.seq}</button>}</span></div>})}</div>}
          <div className="reader-stage">
            <section className="reader-visual" aria-label="Screenshot"><div className="reader-section-bar"><h3><Monitor size={16}/> Screenshot</h3>{step.version&&<button type="button" className="icon" aria-label={zoom?'Fit screenshot':'Zoom screenshot'} title={zoom?'Fit screenshot':'Zoom screenshot'} onClick={()=>setZoom(v=>!v)}>{zoom?<ZoomOut size={17}/>:<ZoomIn size={17}/>}</button>}</div>
              <ScreenStates key={step.id} states={step.states} screenName={step.screenName}>{step.version?<div className="reader-viewport"><div className={zoom?'reader-shot zoom':'reader-shot'}><Shot versionId={step.version.id} width={step.version.width} height={step.version.height} alt={`Screenshot ${step.screenName}`} marks={marks} selected={marker?.id} onSelect={selectMarker}/></div></div>:<div className="reader-no-image"><Monitor size={30}/><strong>No screenshot yet</strong><span>Read the recorded markers below.</span></div>}</ScreenStates>
              <div className="reader-markers"><h3>Buttons & fields</h3>{entries.length?<div className="reader-marker-list">{entries.map(m=><button key={m.id} type="button" aria-pressed={m.id===marker?.id} onClick={()=>selectMarker(m.id)} className={`reader-marker${blocked(m.id)?' dim':''}`}><span className="reader-marker-number">{m.mark?.n??'–'}</span><span><strong>{m.view.label}</strong><small>{MARKER_KINDS[m.view.kind]}{!m.mark?' · Not placed':''}</small></span><span className="quiet small">{m.view.usages.length} API{m.view.usages.length===1?'':'s'}</span></button>)}</div>:<p className="quiet small">No markers documented for this step.</p>}</div>
            </section>
            <section className="reader-inspector" aria-label="Details" aria-live="polite"><div className="reader-section-bar"><h3>{node?'Details':marker?`Details: ${marker.view.label}`:'Details'}</h3></div><div className="reader-inspector-body">{node?<><NodeDetail n={node}/><button type="button" onClick={()=>go({node:undefined})}>{marker?`Back to ${marker.view.label}`:'Close'}</button></>:marker?<MarkerDetail m={marker.view} traces={Object.fromEntries(Object.entries(traces).map(([k,t])=>[k,t.root]))}/>:<p className="quiet">No marker details yet.</p>}<p className="reader-check-note quiet small">{checked}</p></div></section>
          </div>
        </section>
        {marker&&marker.view.usages.length>0&&<section className="card stack"><h2>API request & response</h2>{marker.view.usages.map((u,i)=><ApiBlock key={i} u={u}/>)}</section>}
        <section className={`panel reader-process${full?' full':''}`} aria-label="Behind the scenes"><header><h2><Plug size={17}/> Behind the scenes</h2><div className="row">{marker&&<label className="row small"><input type="checkbox" checked={allApis} onChange={e=>setAllApis(e.target.checked)}/> All APIs in step</label>}<button type="button" className="icon" aria-label={full?'Exit full screen':'Full screen'} onClick={()=>setFull(v=>!v)}>{full?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button></div></header>{visibleItems.length?<TraceView items={visibleItems} selected={nodeId} onSelect={selectNode} initialMode={q.get("diagram")==="1"||nodeId?"diagram":"list"}/>:<div><p className="quiet">No APIs linked{marker&&!allApis?` to ${marker.view.label}`:' to this step'} yet.</p></div>}{node&&<div className="reader-full-detail"><NodeDetail n={node}/></div>}</section>
        <nav className="reader-next" aria-label="Step navigation"><button type="button" disabled={idx===0} onClick={()=>selectStep(steps[idx-1].id)}><ArrowLeft size={16}/> Previous</button><span>{idx+1} / {steps.length}</span><button className="primary" type="button" disabled={idx===steps.length-1} onClick={()=>selectStep(steps[idx+1].id)}>Next step <ArrowRight size={16}/></button></nav>
        </>}
      </div>
    </div>
  </>
}

'use client'
import Link from 'next/link'
import { useState } from 'react'
import type { PustakaPreview } from '@/modules/pustaka-import'
import { actionLabel, recordingDocument, recordingSchema, reviewRecording, type ApiChoice, type Recording } from '@/modules/recording'
import { routeKey } from '@/modules/pustaka-file'
import { send, forget, type Option } from './api'
import { Problem, useAction } from './ui'

type App = {id:number;name:string;baseUrl:string|null}
export function RecordingReview({apps,initialApp}:{apps:App[];initialApp?:number}) {
  const [appId,setAppId]=useState(apps.find(a=>a.id===initialApp)?.id??apps[0].id)
  const [r,setR]=useState<Recording>()
  const [name,setName]=useState('')
  const [kept,setKept]=useState(new Set<number>())
  const [choices,setChoices]=useState<Record<number,ApiChoice>>({})
  const [shots,setShots]=useState(new Set<number>())
  const [plan,setPlan]=useState<PustakaPreview>()
  const [texts,setTexts]=useState<string[]>([])
  const [keys,setKeys]=useState(new Set<string>())
  const [done,setDone]=useState<{saved:number;notes:string[]}>()
  const [fileError,setFileError]=useState('')
  const {run,error,busy}=useAction()
  const app=apps.find(x=>x.id===appId)!
  const review=r&&reviewRecording(r)
  const mismatch=!!r && (!app.baseUrl || new URL(app.baseUrl).origin!==r.origin)
  const toggle=(s:Set<number>, id:number, checked:boolean)=>{const next=new Set(s);if(checked)next.add(id);else next.delete(id);return next}
  const invalidate=()=>{setPlan(undefined);setDone(undefined)}
  const load=async (file?:File)=>{
    setFileError('');setR(undefined);setPlan(undefined);setDone(undefined)
    try { if(!file)return;if(file.size>8_000_000)throw Error('Recording is larger than 8 MB.')
      const parsed=recordingSchema.parse(JSON.parse(await file.text()));const q=reviewRecording(parsed)
      setR(parsed);setName(parsed.name);setKept(new Set(q.actions.filter(a=>!q.duplicate.has(a.id)).map(a=>a.id)));setChoices({});setShots(new Set())
    } catch(e){setFileError(e instanceof Error?e.message:'Invalid recording.')}
  }
  const preview=()=>void run(async()=>{
    if(!r||mismatch||!name.trim()||!kept.size)throw Error('Choose the matching staging app, flow name, and at least one action.')
    const doc=recordingDocument(r,name,kept,choices);const data=[JSON.stringify(doc)];const p=await send<PustakaPreview>('POST','/api/imports/pustaka/preview',{appId,texts:data});setTexts(data);return p
  },p=>{setPlan(p);setKeys(new Set(p.items.filter(x=>x.status==='new'||x.status==='fill').map(x=>x.key)))})
  const apply=()=>void run(async()=>{
    if(!r||!plan||mismatch)throw Error('Preview again before importing.')
    const result=await send<{saved:number;items:PustakaPreview['items']}>('POST','/api/imports/pustaka/apply',{appId,texts,keys:[...keys]})
    forget();const notes=result.items.flatMap(x=>x.notes.map(n=>`${x.name}: ${n}`))
    // Only fill missing screenshots, never replace an existing version automatically.
    if(shots.size){try{const pages=await send<Option[]>('GET',`/api/screens?appId=${appId}`)
      const includedRoutes=new Set(review!.actions.filter(a=>kept.has(a.id)).map(a=>routeKey(a.route)))
      for(const i of shots){const shot=r.shots[i];if(!includedRoutes.has(routeKey(shot.route)))continue
        const page=pages.find(p=>routeKey(p.route)===routeKey(shot.route));if(!page){notes.push(`${shot.route}: page not saved; screenshot skipped.`);continue}
        const form=new FormData();form.set('file',await (await fetch(shot.data)).blob(),'recording.jpg');form.set('onlyFirst','1');if(shot.elements){form.set('positions','{}');form.set('elements',JSON.stringify(shot.elements))}
        try{await send('POST',`/api/screens/${page.id}/versions`,form)}catch(e){notes.push(`${shot.route}: ${e instanceof Error?e.message:'Screenshot not saved'}`)}
      }}catch(e){notes.push(`Screenshots were not imported: ${e instanceof Error?e.message:'Unknown error'}`)}}
    return {saved:result.saved,notes}
  },setDone)
  const updateChoice=(i:number,v:Partial<ApiChoice>)=>{setChoices(old=>({...old,[i]:{...(old[i]??{include:false,actionId:null}),...v}}));invalidate()}
  return <div className="stack">
    <section className="card stack"><h2 style={{margin:0}}>1. Import recording</h2><p className="quiet small">Install the unpacked <code>recorder-extension</code> folder from the Pustaka repository using Chrome’s Extensions page. Open a staging app, start recording, perform the task, then stop and export. No AI or API key needed.</p>
      <label className="f"><span>Application</span><select disabled={busy||!!done} value={appId} onChange={e=>{setAppId(Number(e.target.value));invalidate()}}>{apps.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><small>{app.baseUrl??'Register a staging address first.'}</small></label>
      <label className="f"><span>Recording JSON</span><input type="file" accept=".json,application/json" disabled={busy} onChange={e=>void load(e.target.files?.[0])}/></label>{fileError&&<p role="alert" className="msg">{fileError}</p>}{mismatch&&<p role="alert" className="msg">Recording origin {r!.origin} does not match this app’s staging address. Pick the correct app before importing.</p>}
    </section>
    {r&&review&&!done&&<>
      <section className="card stack"><div className="row between"><h2 style={{margin:0}}>2. Review timeline</h2><span className="tag">{kept.size} / {r.actions.length} included</span></div>
        <label className="f"><span>Flow name</span><input required maxLength={200} value={name} disabled={busy} onChange={e=>{setName(e.target.value);invalidate()}}/></label>
        <p className="quiet small">Possible rapid duplicate clicks are unchecked, never deleted. Repeated requests, page visits and field edits are kept. Uncheck detours manually or restore any activity.</p>
        <div><button type="button" disabled={busy} onClick={()=>{setKept(new Set(r.actions.map(a=>a.id)));invalidate()}}>Restore all</button></div>
        <ul className="plain">{review.actions.map(a=><li key={a.id}><label className="row small"><input type="checkbox" disabled={busy} checked={kept.has(a.id)} onChange={e=>{setKept(toggle(kept,a.id,e.target.checked));invalidate()}}/><code>{Math.round((a.t-review.actions[0].t)/1000)}s</code><span style={{flex:1}}><strong>{actionLabel(a)}</strong> · {a.type} <code>{a.route}</code></span>{review.duplicate.has(a.id)&&<span className="tag warn">Possible duplicate</span>}</label></li>)}</ul>
      </section>
      <section className="card stack"><h2 style={{margin:0}}>3. Review APIs</h2><p className="quiet small">Requests near an action are only candidates, not confirmed dependencies. Choose which API to import and explicitly link it to an action. Requests without a link can still be registered. Enter service codes when the same path belongs to different origins.</p>
        {!r.requests.length&&<p className="quiet">No fetch/XHR requests recorded.</p>}
        <div><button type="button" disabled={busy} onClick={()=>{setChoices(old=>Object.fromEntries(r.requests.map((_,i)=>[i,{...(old[i]??{actionId:null}),include:true}])));invalidate()}}>Include all APIs (no automatic links)</button></div>
        <ul className="plain">{r.requests.map((q,i)=>{const c=choices[i];const candidates=review.candidates[i].ids.filter(id=>kept.has(id));return <li key={i} className="stack"><label className="row"><input type="checkbox" checked={!!c?.include} disabled={busy} onChange={e=>updateChoice(i,{include:e.target.checked})}/><code>{q.method} {q.path}</code><span className="tag">{q.status??'No response'}</span><small className="quiet">{q.origin}</small></label>{c?.include&&<div className="row"><label className="f" style={{flex:1}}><span>Link to action (optional)</span><select value={c.actionId??''} disabled={busy} onChange={e=>updateChoice(i,{actionId:Number(e.target.value)||null})}><option value="">Unlinked API</option>{review.actions.filter(a=>kept.has(a.id)&&routeKey(a.route)===routeKey(q.route)).map(a=><option key={a.id} value={a.id}>{actionLabel(a)} #{a.id}{candidates.includes(a.id)?' (nearby)':''}</option>)}</select></label><label className="f"><span>Service code (optional)</span><input maxLength={100} disabled={busy} placeholder="Unknown" value={c.service??''} onChange={e=>updateChoice(i,{service:e.target.value})}/></label></div>}</li>})}</ul>
      </section>
      {r.shots.length>0&&<section className="card stack"><h2 style={{margin:0}}>4. Review screenshots</h2><p className="quiet small">Select only dummy-data screenshots. Imported only if the page has no image yet; existing versions are never replaced here.</p><div className="grid">{r.shots.map((s,i)=><label className="card stack" key={i}><span className="row"><input type="checkbox" disabled={busy} checked={shots.has(i)} onChange={e=>{setShots(toggle(shots,i,e.target.checked));invalidate()}}/><code>{s.route}</code></span>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={s.data} alt={`Recorded staging page ${s.route}`} style={{width:'100%',objectFit:'contain'}}/></label>)}</div></section>}
      <div><button className="primary" disabled={busy||mismatch||!kept.size||!name.trim()} onClick={preview}>{busy?'Working…':'Preview documentation'}</button></div>
      {plan&&<section className="card stack"><h2 style={{margin:0}}>Publish draft</h2><p className="quiet small">Uses Pustaka’s existing non-destructive import. Existing flow steps are not overwritten; use a new name or the flow editor to update a flow.</p>{plan.warning&&<p className="msg">{plan.warning}</p>}{plan.bad.map((b,i)=><p className="msg" key={i}>{b}</p>)}<ul className="plain">{plan.items.map(it=><li key={it.key}><label className="row"><input type="checkbox" checked={keys.has(it.key)} disabled={busy||it.status==='skip'||it.status==='same'} onChange={e=>setKeys(old=>{const k=new Set(old);if(e.target.checked)k.add(it.key);else k.delete(it.key);return k})}/><span>{it.group}: {it.name}</span><span className="tag">{it.status}</span></label>{it.notes.map((n,i)=><p className="quiet small" key={i}>{n}</p>)}</li>)}</ul><div><button className="primary" disabled={busy||(!keys.size&&!shots.size)||mismatch} onClick={apply}>{busy?'Saving…':'Publish draft'}</button></div></section>}
    </>}
    <Problem error={error}/>{done&&<section className="card stack"><h2>Draft imported</h2><p>{done.saved} documentation items saved. Unconfirmed API relationships and backend rules remain undocumented.</p>{done.notes.map((n,i)=><p className="msg" key={i}>{n}</p>)}<div className="row"><Link className="btn primary" href="/flows">View flows</Link><Link className="btn" href={`/isi?app=${appId}`}>Complete pages & markers</Link></div></section>}
  </div>
}

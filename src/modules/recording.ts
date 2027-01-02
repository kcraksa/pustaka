import { z } from 'zod'
import { METHODS } from './path'
import { routeKey, markerRef } from './pustaka-file'
import { elementsSchema } from './match'

/** Local, sanitized export. Never accept request/response bodies or typed values. */
const origin = z.url({ protocol: /^https?$/ }).refine(v => { const u = new URL(v); return u.origin === v })
const path = z.string().min(1).max(500).refine(v => v.startsWith('/') && !v.includes('?') && !v.startsWith('//'))
const target = z.object({ label: z.string().min(1).max(120), testId: z.string().max(120), name: z.string().max(120), tag: z.string().max(30) })
const action = z.object({ id: z.number().int().positive(), type: z.enum(['page','click','field']), route: path, t: z.number().int().nonnegative(), target: target.optional() }).refine(a => a.type === 'page' || !!a.target)
const request = z.object({ method: z.enum(METHODS), path, origin, route: path, t: z.number().int().nonnegative(), status: z.number().int().min(100).max(599).nullable() })
const shot = z.object({ route: path, data: z.string().max(450_024).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/), elements: elementsSchema.optional() })
export const recordingSchema = z.object({ version: z.literal(1), name: z.string().trim().min(1).max(200), origin, actions: z.array(action).min(1).max(350), requests: z.array(request).max(700), shots: z.array(shot).max(8) }).refine(r => new Set(r.actions.map(a=>a.id)).size===r.actions.length, 'Duplicate event ids')
export type Recording = z.infer<typeof recordingSchema>
export type RecordedAction = Recording['actions'][number]
export const actionLabel = (a: RecordedAction) => a.target?.label ?? a.route
const sameTarget = (a: RecordedAction,b: RecordedAction) => a.type===b.type && a.route===b.route && !!a.target && !!b.target && (a.target.testId && b.target.testId ? a.target.testId===b.target.testId : a.target.name && b.target.name ? a.target.name===b.target.name : a.target.label===b.target.label && a.target.tag===b.target.tag)
/** Time proximity is NOT proof of causation. Every relationship requires explicit approval. */
export function reviewRecording(r: Recording) {
  const actions = [...r.actions].sort((a,b)=>a.t-b.t || a.id-b.id)
  const candidates = r.requests.map((q,i) => ({ index:i, ids: actions.filter(a => routeKey(a.route)===routeKey(q.route) && a.t<=q.t && q.t-a.t<=1500).map(a=>a.id) }))
  const duplicate = new Set<number>()
  for (let i=1;i<actions.length;i++) {
    const a=actions[i], b=actions[i-1]
    // Preserve field edits, visits, and repeat submissions with any observed network activity.
    if(a.type==='click' && b.type==='click' && sameTarget(a,b) && a.t-b.t<=350 && !r.requests.some(q=>q.t>=b.t-100 && q.t<=a.t+1500)) duplicate.add(a.id)
  }
  return {actions,candidates,duplicate}
}

export type ApiChoice = { include: boolean; actionId: number | null; service?: string }
export function recordingDocument(r: Recording, name: string, kept: Set<number>, choices: Record<number, ApiChoice>) {
  const actions=reviewRecording(r).actions.filter(a=>kept.has(a.id))
  const screens=new Map<string,{name:string;route:string;markers: {label:string;kind:'button'|'field'|'section';testId:string|null;match:{text:string|null;name:string|null};usages:{service:string|null;endpoint:string;trigger:'click'|'type'|'load'}[]}[]}>()
  const markers=new Map<number, (typeof screens extends Map<string,infer S> ? S : never)['markers'][number]>()
  const steps:{key:string;screen:string;label:string|null;markerRefs:string[]}[]=[]
  if(actions.length>100)throw Error('A flow supports at most 100 actions. Exclude incidental actions or split this recording into smaller flows.')
  for(const a of actions){
    const key=routeKey(a.route)
    let screen=screens.get(key)
    if(!screen){ screen={name:a.route==='/'?'Home':a.route,route:a.route,markers:[]};screens.set(key,screen) }
    if(a.target || a.type==='page'){
      const t=a.target, kind=a.type==='page'?'section':a.type==='field'?'field':'button'
      const label=t?.label??'Page load'
      let m=screen.markers.find(m=>m.kind===kind && (t?.testId ? m.testId===t.testId : t?.name ? m.match.name===t.name : m.label===label))
      if(!m){m={label,kind,testId:t?.testId||null,match:{text:t?.label||null,name:t?.name||null},usages:[]};screen.markers.push(m)}
      markers.set(a.id,m)
    }
    steps.push({key:`step-${steps.length+1}`,screen:screen.route,label:a.target?.label??null,markerRefs:[]})
  }
  const endpoints=new Map<string,{service:string|null;method:string;path:string;label:string}>()
  // An explicit service is required to distinguish identical paths on separate origins.
  const origins=new Map<string,Set<string>>()
  r.requests.forEach((q,i)=>{if(choices[i]?.include){const key=`${q.method} ${q.path}`;const set=origins.get(key)??new Set();set.add(q.origin);origins.set(key,set)}})
  for(const [i,q] of r.requests.entries()){
    const choice=choices[i];if(!choice?.include)continue
    const service=choice.service?.trim()||null
    if(!service && (origins.get(`${q.method} ${q.path}`)?.size??0)>1)throw Error(`Choose service names for ${q.method} ${q.path} on different origins.`)
    const endpoint=`${q.method} ${q.path}`
    endpoints.set(`${service??''} ${endpoint}`,{service,method:q.method,path:q.path,label:endpoint})
    const a=actions.find(a=>a.id===choice.actionId), m=a&&markers.get(a.id)
    if(a && m && routeKey(a.route)===routeKey(q.route)){
      const trigger=a.type==='page'?'load':a.type==='field'?'type':'click'
      if(!m.usages.some(u=>u.service===service&&u.endpoint===endpoint&&u.trigger===trigger))m.usages.push({service,endpoint,trigger})
    }
  }
  actions.forEach((a,i)=>{const m=markers.get(a.id);if(m&&(m.kind!=='section'||m.usages.length))steps[i].markerRefs=[markerRef(m)]})
  return {screens:[...screens.values()].map(s=>({...s,markers:s.markers.filter(m=>m.kind!=='section'||m.usages.length)})),endpoints:[...endpoints.values()],flows:steps.length?[{name:name.trim(),steps}]:[]}
}

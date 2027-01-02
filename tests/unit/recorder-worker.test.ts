import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { expect, it } from 'vitest'

it('records metadata only, supports pause/resume, and exports a stopped session', async () => {
  let store: Record<string,unknown> = {}, attached=false
  let onMessage: any, onNetwork: any, onDetach: any
  const chrome={storage:{session:{get:async()=>structuredClone(store),set:async(v:object)=>{store={...store,...structuredClone(v)}},remove:async(k:string)=>{delete store[k]}}},
    tabs:{get:async()=>({id:1,url:'https://staging.example.com/orders?private=1'}),sendMessage:async()=>{},onUpdated:{addListener:()=>{}}},
    scripting:{executeScript:async()=>[]},
    debugger:{attach:async()=>{attached=true},detach:async()=>{attached=false},sendCommand:async(_:unknown,method:string)=>method==='Page.getFrameTree'?{frameTree:{frame:{id:'main'}}}:{},onEvent:{addListener:(fn:unknown)=>{onNetwork=fn}},onDetach:{addListener:(fn:unknown)=>{onDetach=fn}}},
    runtime:{onMessage:{addListener:(fn:unknown)=>{onMessage=fn}}}}
  vm.runInNewContext(readFileSync(new URL('../../recorder-extension/worker.js',import.meta.url),'utf8'),{chrome,URL,Date,setTimeout:()=>0,structuredClone})
  const call=(kind:string,extra:object={},sender:object={})=>new Promise<any>(resolve=>onMessage({kind,...extra},sender,resolve))
  expect((await call('start',{tabId:1,name:'Test',consent:true,screenshots:false})).ok).toBe(true)
  expect(attached).toBe(true)
  await call('action',{type:'click',route:'/orders',target:{label:'Save',testId:'save',name:'',tag:'button'}},{tab:{id:1},frameId:0})
  onNetwork({tabId:1},'Network.requestWillBeSent',{type:'Fetch',requestId:'one',request:{method:'POST',url:'https://staging.example.com/orders/123?token=hidden',headers:{authorization:'hidden'},postData:'hidden'}})
  await call('status')
  onNetwork({tabId:1},'Network.responseReceived',{requestId:'one',response:{status:201,headers:{cookie:'hidden'}}})
  await call('toggle')
  await call('action',{type:'click',route:'/orders',target:{label:'Paused',testId:'pause',name:'',tag:'button'}},{tab:{id:1},frameId:0})
  expect((await call('status')).session.status).toBe('paused')
  await call('toggle');await call('stop')
  expect(attached).toBe(false)
  const {recording}=await call('export')
  expect(recording.actions.map((a:any)=>a.target?.label).filter(Boolean)).toEqual(['Save'])
  expect(recording.requests).toHaveLength(1)
  expect(recording.requests[0]).toMatchObject({path:'/orders/:id',method:'POST',status:201})
  expect(JSON.stringify(recording)).not.toContain('hidden')
  expect(JSON.stringify(recording)).not.toContain('private=')
  expect(onDetach).toBeTypeOf('function')
  await call('discard');expect((await call('status')).session).toBeNull()
})

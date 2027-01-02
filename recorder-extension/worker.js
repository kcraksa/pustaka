const KEY = 'pustaka-session', LIMIT = 350, REQUEST_LIMIT = 700, SHOT_LIMIT = 8
let pending = Promise.resolve()
const queue = fn => { const task = pending.then(fn); pending = task.catch(() => {}); return task }
const get = async () => (await chrome.storage.session.get(KEY))[KEY] || null
const put = s => chrome.storage.session.set({ [KEY]: s })
const safePath = raw => {
  // Never retain query strings. Normalize common identifiers; the operator must still use test data.
  return raw.split('?')[0].split('/').map(s => /^\d+$|^[0-9a-f]{8}-[0-9a-f-]{27,}$|^[0-9a-f]{24,}$/i.test(s) ? ':id' : s).join('/').slice(0, 500) || '/'
}
const summary = s => s && ({ name:s.name, status:s.status, screenshots:s.screenshots, actions:s.actions.length, requests:s.requests.length, shots:s.shots.length, warning:s.warning })
async function control(s,active) { try { await chrome.tabs.sendMessage(s.tabId,{kind:'recording-control',active}) } catch {} }
async function detach(s) { await control(s,false); try { await chrome.debugger.detach({tabId:s.tabId}) } catch {} }
async function stop(s, warning) { s.status = 'stopped'; if(warning) s.warning = warning; await put(s); await detach(s) }
async function sameTab(s) { const tab = await chrome.tabs.get(s.tabId); return new URL(tab.url).origin === s.origin }
async function inject(s) { if (await sameTab(s)) { await chrome.scripting.executeScript({target:{tabId:s.tabId},files:['content.js']}); await control(s,s.status==='recording') } else await stop(s,'Left the registered origin') }
async function shot(s, route) {
  if (!s.screenshots || s.status !== 'recording' || !route || s.shots.length >= SHOT_LIMIT || !await sameTab(s)) return
  if (s.shots.some(x => x.route === route)) return
  try {
    const [{result}] = await chrome.scripting.executeScript({target:{tabId:s.tabId},func:()=>{
      const clean = s => (s||'').replace(/\s+/g,' ').trim().slice(0,120)
      const elements=[]
      for(const el of document.querySelectorAll('button,a,input,select,textarea,[role=button],[role=link],[data-testid]')) {
        if(elements.length>=150 || el.matches('input[type=password],input[autocomplete^=cc-],input[autocomplete=one-time-code]'))continue
        const b=el.getBoundingClientRect(), x=Math.max(0,b.left), y=Math.max(0,b.top), w=Math.min(innerWidth,b.right)-x, h=Math.min(innerHeight,b.bottom)-y
        if(w<=0||h<=0||getComputedStyle(el).visibility==='hidden')continue
        const field=el.matches('input,select,textarea'), testId=clean(el.getAttribute('data-testid')), name=clean(el.getAttribute('name')||el.id)
        const label=clean(el.getAttribute('aria-label')||(field?el.labels?.[0]?.textContent:el.textContent))
        elements.push({kind:field?'field':'button',texts:label?[label]:[],names:name?[name]:[],testId:testId||null,row:false,x:x/innerWidth*100,y:y/innerHeight*100,w:w/innerWidth*100,h:h/innerHeight*100})
      }
      return {path:location.pathname+(location.hash.startsWith('#/')?location.hash.split('?')[0]:''),elements}
    }})
    if(safePath(result.path)!==route)return
    const {data} = await chrome.debugger.sendCommand({tabId:s.tabId}, 'Page.captureScreenshot', {format:'jpeg',quality:55,captureBeyondViewport:false})
    const tab=await chrome.tabs.get(s.tabId), u=new URL(tab.url)
    if(u.origin!==s.origin||safePath(u.pathname+(u.hash.startsWith('#/')?u.hash.split('?')[0]:''))!==route)return
    if(data && data.length < 450000){s.shots.push({route,data:`data:image/jpeg;base64,${data}`,elements:result.elements});await put(s)}else{s.warning='Screenshot too large';await put(s)}
  }catch{s.warning='Screenshot unavailable';await put(s)}
}
function laterShot(tabId, route) { setTimeout(() => { void queue(async () => { const s=await get(); if(s?.tabId===tabId && s.route===route) await shot(s,route) }) }, 800) }
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  queue(async () => {
    let s = await get()
    if (m.kind === 'status') return { session: summary(s) }
    if (m.kind === 'start') {
      if (s) throw Error('Export or discard the existing recording first.')
      if (!m.consent || !m.name?.trim()) throw Error('Confirm test data and enter a flow name.')
      const tab = await chrome.tabs.get(m.tabId), u = new URL(tab.url)
      if (!['http:', 'https:'].includes(u.protocol)) throw Error('Open a staging web application first.')
      await chrome.debugger.attach({ tabId:tab.id }, '1.3')
      try {
        await chrome.debugger.sendCommand({tabId:tab.id},'Network.enable')
        await chrome.debugger.sendCommand({tabId:tab.id},'Page.enable')
        const {frameTree}=await chrome.debugger.sendCommand({tabId:tab.id},'Page.getFrameTree')
        const route=safePath(u.pathname+(u.hash.startsWith('#/')?u.hash.split('?')[0]:''))
        s={version:1,name:m.name.trim().slice(0,200),origin:u.origin,tabId:tab.id,frameId:frameTree.frame.id,status:'recording',screenshots:!!m.screenshots,actions:[{id:1,type:'page',route,t:Date.now()}],requests:[],shots:[],route,warning:null}
        await put(s); await inject(s); laterShot(s.tabId,route)
      } catch(e) { await chrome.storage.session.remove(KEY); await detach({tabId:tab.id}); throw e }
      return {}
    }
    if (!s) throw Error('No recording.')
    if (m.kind === 'action') {
      if (sender.tab?.id !== s.tabId || sender.frameId !== 0 || s.status !== 'recording' || !await sameTab(s)) return {}
      if (!['page','click','field'].includes(m.type) || typeof m.route !== 'string' || !m.route.startsWith('/')) return {}
      if (s.actions.length >= LIMIT) { await stop(s,'Action limit reached'); return {} }
      const route = safePath(m.route), t=Date.now()
      if (route !== s.route || !s.actions.length) { s.route=route; s.actions.push({id:s.actions.length+1,type:'page',route,t}); laterShot(s.tabId,route) }
      if (m.type !== 'page' && m.target && s.actions.length < LIMIT) s.actions.push({id:s.actions.length+1,type:m.type,route,t,target:m.target})
      await put(s); return {}
    }
    if(m.kind==='toggle' && s.status!=='stopped'){ if(s.status==='recording'){s.status='paused';await put(s);await control(s,false)}else{if(s.actions.length>=LIMIT){await stop(s,'Action limit reached');return {}}if(!await sameTab(s)){await stop(s,'Left the registered origin');return {}}s.status='recording';s.route=null;await put(s);await inject(s)}return {} }
    if (m.kind === 'shot') { await shot(s,s.route); return {} }
    if (m.kind === 'stop') { await stop(s); return {} }
    if (m.kind === 'discard') { await detach(s); await chrome.storage.session.remove(KEY); return {} }
    if (m.kind === 'export' && s.status==='stopped') { const {version,name,origin,actions,requests,shots}=s; return { recording:{version,name,origin,actions,requests:requests.map(({id,...r})=>r),shots} } }
    throw Error('This action is not available now.')
  }).then(r => reply({ok:true,...r}),e => reply({ok:false,error:e.message})); return true
})
chrome.debugger.onEvent.addListener((source, method, p) => {
  if (!['Network.requestWillBeSent','Network.responseReceived','Page.frameNavigated','Page.navigatedWithinDocument'].includes(method)) return
  void queue(async () => {
    const s=await get(); if(!s || s.tabId!==source.tabId || s.status==='stopped') return
    if(method.startsWith('Page.')) {
      const frame=p.frame; if(frame?.parentId || (!frame&&p.frameId!==s.frameId))return
      let u;try{u=new URL(frame?.url??p.url)}catch{return}
      if(u.origin!==s.origin){await stop(s,'Left the registered origin');return}
      if(frame)s.frameId=frame.id
      const route=safePath(u.pathname+(u.hash.startsWith('#/')?u.hash.split('?')[0]:''))
      if(s.status==='recording'&&route!==s.route){if(s.actions.length>=LIMIT){await stop(s,'Action limit reached');return}s.route=route;s.actions.push({id:s.actions.length+1,type:'page',route,t:Date.now()});laterShot(s.tabId,route)}
      await put(s);return
    }
    if(s.status!=='recording')return
    if(method==='Network.requestWillBeSent') {
      if(!['XHR','Fetch'].includes(p.type) || s.requests.length>=REQUEST_LIMIT || !s.route) return
      let u; try {u=new URL(p.request.url)} catch{return}
      if(!['http:','https:'].includes(u.protocol))return
      // Only method, normalized path and origin; no headers, bodies, query, or fragments.
      if(!['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(p.request.method))return
      s.requests.push({id:p.requestId,method:p.request.method,path:safePath(u.pathname),origin:u.origin,route:s.route,t:Date.now(),status:null})
    } else {const row=s.requests.findLast(x=>x.id===p.requestId); if(!row)return; row.status=p.response.status>=100&&p.response.status<=599?Math.trunc(p.response.status):null}
    await put(s)
  }).catch(()=>{})
})
chrome.tabs.onUpdated.addListener((id,change) => { if(!change.url && change.status!=='complete')return; void queue(async()=>{const s=await get();if(s?.tabId===id && s.status!=='stopped'){if(!await sameTab(s))await stop(s,'Left the registered origin');else if(change.status==='complete')await inject(s)}}).catch(()=>{}) })
chrome.debugger.onDetach.addListener(src=>{void queue(async()=>{const s=await get();if(s?.tabId===src.tabId&&s.status!=='stopped'){await control(s,false);s.status='stopped';s.warning='Browser debugger disconnected';await put(s)}})})

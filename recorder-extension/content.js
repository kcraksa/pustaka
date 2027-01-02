// Injected only into the selected staging tab, in an isolated world.
(() => {
  if (globalThis.__pustakaRecorder) return
  globalThis.__pustakaRecorder = true
  const clean = s => (s || '').replace(/\s+/g, ' ').trim().slice(0, 120)
  const send = data => { chrome.runtime.sendMessage({ kind: 'action', ...data }).catch(() => {}) }
  const route = () => `${location.pathname}${location.hash.startsWith('#/') ? location.hash.split('?')[0] : ''}`
  let active = false, lastRoute = ''
  const page = () => { if (!active) return; const value = route(); if (value !== lastRoute) { lastRoute = value; send({ type: 'page', route: value }) } }
  const element = (event, type) => {
    if (!active || !event.isTrusted || !(event.target instanceof Element)) return
    page()
    const el = event.target.closest('button,a,input,select,textarea,[role=button],[role=link],[data-testid]')
    if (!el) return
    const field = el.matches('input,select,textarea')
    if (field && type === 'click') return
    if (type === 'change' && !field) return
    if (el.matches('input[type=password],input[autocomplete^=cc-],input[autocomplete=one-time-code]')) return
    // No form values, placeholders, surrounding text, hrefs or arbitrary HTML.
    const testId = clean(el.getAttribute('data-testid')), name = clean(el.getAttribute('name') || el.id)
    const label = clean(el.getAttribute('aria-label') || (field ? el.labels?.[0]?.textContent : el.textContent)) || testId || name || (field ? 'Field' : 'Button')
    send({ type: field ? 'field' : 'click', route: route(), target: { label, testId, name, tag: el.tagName.toLowerCase() } })
  }
  document.addEventListener('click', e => element(e, 'click'), true)
  document.addEventListener('change', e => element(e, 'change'), true)
  window.addEventListener('popstate', page)
  window.addEventListener('hashchange', page)
  setInterval(page, 500)
  chrome.runtime.onMessage.addListener(m => { if (m.kind === 'recording-control') { active = !!m.active; lastRoute = ''; if (active) page() } })
})()

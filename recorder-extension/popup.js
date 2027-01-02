const $ = id => document.getElementById(id)
async function call(kind, extra = {}) {
  const r = await chrome.runtime.sendMessage({ kind, ...extra })
  if (!r?.ok) throw new Error(r?.error || 'Recorder not available.')
  return r
}
function render(s) {
  $('setup').hidden = !!s
  $('controls').hidden = !s
  $('status').textContent = s ? `${s.status === 'recording' ? '● Recording' : s.status === 'paused' ? 'Paused' : 'Finished'} — ${s.name}` : 'Ready'
  $('counts').textContent = s ? `${s.actions} actions · ${s.requests} requests · ${s.shots} screenshots${s.warning ? ` · ${s.warning}` : ''}` : ''
  $('pause').textContent = s?.status === 'paused' ? 'Resume' : 'Pause'
  $('pause').disabled = !s || s.status === 'stopped'
  $('shot').disabled = !s || s.status !== 'recording' || !s.screenshots
  $('stop').disabled = !s || s.status === 'stopped'
  $('download').disabled = !s || s.status !== 'stopped'
}
async function run(fn) { $('error').textContent = ''; try { await fn(); render((await call('status')).session) } catch (e) { $('error').textContent = e.message } }
$('setup').onsubmit = e => { e.preventDefault(); void run(async () => { const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); await call('start', { tabId: tab.id, name: $('name').value, consent: $('consent').checked, screenshots: $('shots').checked }) }) }
$('pause').onclick = () => run(() => call('toggle'))
$('stop').onclick = () => run(() => call('stop'))
$('shot').onclick = () => run(() => call('shot'))
$('discard').onclick = () => { if (confirm('Discard this recording?')) void run(() => call('discard')) }
$('download').onclick = () => run(async () => { const { recording } = await call('export'); const url = URL.createObjectURL(new Blob([JSON.stringify(recording)], {type:'application/json'})); const a = document.createElement('a'); a.href = url; a.download = 'pustaka-recording.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000) })
void run(async () => {})

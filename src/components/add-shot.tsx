'use client'
import { Camera, ExternalLink } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { type ApiError, send } from './api'
import { EntityButton } from './form'
import { Problem, useAction } from './ui'

export type ShotApp = { id: number; version: number; name: string; code: string; baseUrl: string | null; repoUrl: string | null }
export type ShotSetup = { app: ShotApp; canShoot: boolean; canOpenWindow: boolean; isAdmin: boolean }
type Way = 'web' | 'file' | 'command'

/** Usulan tanda hasil pemotretan bertahan selama tab ini terbuka, supaya tidak hilang saat halaman dimuat ulang. */
export const hintKey = (versionId: number) => `usulan:${versionId}`

function FromWeb({ screen, setup, url: start, onDone }: { screen: { id: number; route: string }; setup: ShotSetup; url?: string; onDone: () => void }) {
  const { app, canOpenWindow } = setup
  const [url, setUrl] = useState(start ?? `${app.baseUrl?.replace(/\/+$/, '')}${screen.route}`)
  const [size, setSize] = useState('laptop')
  const [opened, setOpened] = useState(false)
  const { run, error, busy } = useAction()
  const take = (from: 'url' | 'window') => void run(() => send('POST', `/api/screens/${screen.id}/capture`, { from, url, size }), (r) => {
    sessionStorage.setItem(hintKey(r.id), JSON.stringify(r.found))
    onDone()
  })
  const open = () => void run(() => send('POST', `/api/screens/${screen.id}/capture`, { from: 'open', url }), () => setOpened(true))
  const login = (error as ApiError | undefined)?.code === 'NEEDS_LOGIN'
  const params = /\/[:{[]/.test(url.replace(/^https?:\/\//, ''))
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); take('url') }}>
      <label className="f"><span>Page address</span><input type="url" required maxLength={2000} value={url} onChange={(e) => setUrl(e.target.value)} />
        <small>{params ? 'Replace parts like :id with a real one, e.g. 1.' : 'The whole page is captured, top to bottom.'}</small></label>
      <div className="row" role="radiogroup" aria-label="Screen size"><span className="small quiet">Size</span><span className="seg">{[['laptop', 'Laptop'], ['hp', 'Phone']].map(([v, t]) => <label key={v}><input type="radio" name="size" checked={size === v} onChange={() => setSize(v)} /><span>{t}</span></label>)}</span></div>
      <Problem error={error} />
      {login && !canOpenWindow && <p className="msg info">Choose “Command line” to sign in first, or upload an image.</p>}
      <div className="row"><button className={login || opened ? undefined : 'primary'} disabled={busy || params}><Camera size={16} />{busy ? 'Taking it, up to 30 seconds…' : 'Take screenshot'}</button>
        {canOpenWindow && <button type="button" className={login && !opened ? 'primary' : undefined} disabled={busy || params} onClick={open}><ExternalLink size={16} />{opened ? 'Open this address in the window' : 'Need to sign in? Open Chrome'}</button>}</div>
      {opened && <div className="msg info stack"><ol className="path"><li>Sign in, in the Chrome window that opened.</li><li>Go to the page you want.</li><li>Come back and click the button below.</li></ol>
        <div><button type="button" className="primary" disabled={busy} onClick={() => take('window')}><Camera size={16} />{busy ? 'Taking it…' : 'Capture the window'}</button></div></div>}
    </form>
  )
}

function FromFile({ screenId, onDone }: { screenId: number; onDone: () => void }) {
  const { run, error, busy } = useAction()
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<string>()
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); setFile(f) } }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [])
  useEffect(() => { if (!file) return; const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u) }, [file])
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (!file) return; const f = new FormData(); f.set('file', file); void run(() => send('POST', `/api/screens/${screenId}/versions`, f), onDone) }}>
      <label className="f drop"><span>Choose an image, drop it here, or press Ctrl+V</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0])} /><small>PNG, JPEG, or WebP, up to 5 MB.</small></label>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {file && preview && <img src={preview} alt="Preview of the image to upload" className="preview" />}
      <details><summary>How to capture a long page in Chrome</summary><p className="small quiet" style={{ margin: '.5rem 0 0' }}>Press F12, then Ctrl+Shift+P, type “full size”, and choose <strong>Capture full size screenshot</strong>.</p></details>
      <Problem error={error} />
      <div><button className="primary" disabled={busy || !file}>{busy ? 'Uploading…' : 'Upload'}</button></div>
    </form>
  )
}

function FromCommand({ screen, app }: { screen: { id: number; route: string }; app: ShotApp }) {
  const [token, setToken] = useState('')
  const { run, error, busy } = useAction()
  return <div className="stack">
    <p style={{ margin: 0 }}>Runs on your laptop. Your staging login is never sent to Pustaka.</p>
    {token ? <><p className="msg ok">Copy it now: the token is shown once and lasts 30 days.</p><pre tabIndex={0}>{`PUSTAKA_TOKEN=${token} \\\npnpm capture --pustaka ${location.origin} \\\n  --staging ${app.baseUrl ?? 'https://staging-address'} \\\n  --screens ${screen.id}:${screen.route} --channel chrome`}</pre><p className="small quiet" style={{ margin: 0 }}>Replace parts like :id with a real one. Need to sign in? Run it with <code>--login</code> first.</p></>
      : <><Problem error={error} /><div><button type="button" className="primary" disabled={busy} onClick={() => run(() => send('POST', '/api/tokens', { appId: app.id, days: 30 }), (r) => setToken(r.token))}>Create the command</button></div></>}
  </div>
}

export function AddShot({ screen, setup, url, title, onDone, onCancel }: { screen: { id: number; route: string }; setup: ShotSetup; url?: string; title: string; onDone: () => void; onCancel?: () => void }) {
  const id = useId()
  const { app, canShoot, isAdmin } = setup
  const [way, setWay] = useState<Way>(canShoot && app.baseUrl ? 'web' : 'file')
  const ways: [Way, string][] = [['web', 'From a web address'], ['file', 'Upload or paste'], ['command', 'Command line']]
  return (
    <section className="card stack" aria-label={title}>
      <div className="row between"><h2 style={{ margin: 0 }}>{title}</h2>{onCancel && <button type="button" className="ghost" onClick={onCancel}>Cancel</button>}</div>
      <div><span className="seg wrap" role="radiogroup" aria-label="How to add the screenshot">{ways.map(([v, t]) => <label key={v}><input type="radio" name={id} checked={way === v} onChange={() => setWay(v)} /><span>{t}</span></label>)}</span></div>
      {way === 'web' && (!canShoot ? <p className="msg">This is turned off on this server. Choose another way above.</p>
        : !app.baseUrl ? <div className="msg stack"><span>{app.name} has no staging address yet.{!isAdmin && ' Ask an admin to add it.'}</span>{isAdmin && <div><EntityButton kind="apps" label="Add staging address" initial={app} /></div>}</div>
        : <FromWeb screen={screen} setup={setup} url={url} onDone={onDone} />)}
      {way === 'file' && <FromFile screenId={screen.id} onDone={onDone} />}
      {way === 'command' && <FromCommand screen={screen} app={app} />}
      <p className="small quiet" style={{ margin: 0 }}>Use staging or dummy data only. No customer data.</p>
    </section>
  )
}

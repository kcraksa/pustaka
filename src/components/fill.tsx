'use client'
import { Check } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { pathPattern } from '@/modules/curl'
import { type Option, options, send } from './api'
import type { ShotApp } from './add-shot'
import { Problem, useAction } from './ui'

export type WizStep = { title: string; value?: string; href?: string; done: boolean }
export function Steps({ items, at }: { items: WizStep[]; at: number }) {
  return <ol className="wiz" aria-label="Progress">{items.map((s, i) => {
    const done = s.done && i !== at
    const body = <><span className="num">{done ? <Check size={14} aria-hidden /> : i + 1}</span><span><strong>{s.title}</strong>{s.value && <small>{s.value}</small>}</span></>
    return <li key={s.title} aria-current={i === at ? 'step' : undefined} className={done ? 'done' : undefined}>{s.href && i !== at ? <Link href={s.href}>{body}</Link> : <span>{body}</span>}</li>
  })}</ol>
}

/** Alamat dari browser dijadikan route: "https://x/orders/12?tab=1" -> "/orders/:id". */
function toRoute(raw: string): { route: string; url?: URL } {
  const s = raw.trim()
  if (!/^https?:\/\//i.test(s)) return { route: s && !s.startsWith('/') ? `/${s}` : s }
  try { const url = new URL(s); return { url, route: url.hash.startsWith('#/') ? `${url.pathname}#${pathPattern(url.hash.slice(1).split('?')[0])}` : pathPattern(url.pathname) } } catch { return { route: '' } }
}

export function NewScreen({ app, isAdmin }: { app: ShotApp; isAdmin: boolean }) {
  const router = useRouter()
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const [twin, setTwin] = useState<Option>()
  const { run, error, busy } = useAction()
  const { route, url } = toRoute(address)
  const fills = !!url && !app.baseUrl && isAdmin
  const other = !!url && !!app.baseUrl && new URL(app.baseUrl).origin !== url.origin
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault()
      setTwin(undefined)
      void run(async () => {
        const same = (await options('screens', `appId=${app.id}`)).find((o) => o.route === route)
        if (same) { setTwin(same); return null }
        if (fills) await send('PATCH', `/api/apps/${app.id}`, { version: app.version, baseUrl: url.origin })
        return send('POST', '/api/screens', { appId: app.id, name, route })
      }, (r) => { if (r) router.push(`/isi?screen=${r.id}${url && !other ? `&url=${encodeURIComponent(url.href)}` : ''}`) })
    }}>
      <label className="f"><span>Page address</span><input required autoFocus maxLength={2000} value={address} onChange={(e) => setAddress(e.target.value)} />
        <small>Copy it from your browser.{url && route && <> Saved as <code>{route}</code>.</>}{fills && <> <code>{url.origin}</code> becomes the staging address of {app.name}.</>}</small></label>
      {other && <p className="msg">This is not the staging address of {app.name} (<code>{app.baseUrl}</code>). Is it the right app?</p>}
      <label className="f"><span>Page name</span><input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></label>
      {twin && <p className="msg info">This page already exists: “{twin.name}”. <Link href={`/isi?screen=${twin.id}`}>Open it</Link></p>}
      <Problem error={error} />
      <div><button className="primary" disabled={busy || !route}>{busy ? 'Saving…' : 'Next: screenshot'}</button></div>
    </form>
  )
}

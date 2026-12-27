'use client'
import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { buildCurl, parseCurl, pathParams, shapeText, type ParsedCurl } from '@/modules/curl'

type Api = { method: string; path: string; gatewayPath?: string | null; request: string | null }

/** Perintah siap tempel ke terminal. Alamat API diingat per service, di browser ini saja. */
export function CurlBox({ api, service }: { api: Api; service: string }) {
  const [base, setBase] = useState('')
  const [params, setParams] = useState<Record<string, string>>({})
  const [auth, setAuth] = useState(true)
  const [gateway, setGateway] = useState(false)
  const [copied, setCopied] = useState<'yes' | 'manual'>()
  const pre = useRef<HTMLPreElement>(null)
  const key = `api-base:${gateway ? 'gateway' : service}`
  useEffect(() => { setBase(localStorage.getItem(key) ?? '') }, [key])
  const path = gateway && api.gatewayPath ? api.gatewayPath : api.path
  const text = buildCurl({ ...api, path }, { base: base.trim() || 'https://API-ADDRESS', params, auth })
  const copy = () => navigator.clipboard.writeText(text).then(() => { setCopied('yes'); setTimeout(() => setCopied(undefined), 2000) })
  return (
    <div className="stack">
      <div className="row" style={{ alignItems: 'end' }}>
        <label className="f" style={{ flex: '1 1 220px' }}><span>API address</span><input value={base} onChange={(e) => { setBase(e.target.value); localStorage.setItem(key, e.target.value) }} placeholder="https://api-staging.example.com" /></label>
        {pathParams(path).map((p) => <label key={p} className="f" style={{ flex: '0 1 110px' }}><span>{p}</span><input value={params[p] ?? ''} placeholder="1" onChange={(e) => setParams((x) => ({ ...x, [p]: e.target.value }))} /></label>)}
      </div>
      <div className="row small">
        <label className="row"><input type="checkbox" checked={auth} onChange={(e) => setAuth(e.target.checked)} />Use a login token</label>
        {api.gatewayPath && <label className="row"><input type="checkbox" checked={gateway} onChange={(e) => setGateway(e.target.checked)} />Use the gateway</label>}
      </div>
      <pre ref={pre} tabIndex={0} aria-label="cURL command">{text}</pre>
      <div className="row"><button type="button" onClick={() => {
        const manual = () => { getSelection()?.selectAllChildren(pre.current!); setCopied('manual') }
        // Clipboard hanya ada di https atau localhost.
        if (navigator.clipboard) void copy().catch(manual); else manual()
      }}>{copied === 'yes' ? <Check size={15} /> : <Copy size={15} />}{copied === 'yes' ? 'Copied' : 'Copy cURL'}</button>
        <span className="small quiet" role="status">{copied === 'manual' ? 'Selected. Press Ctrl+C to copy.' : auth && <>First run: <code>export TOKEN=…</code></>}</span></div>
    </div>
  )
}

/** Mengisi form API dari "Copy as cURL" di browser. Teks yang ditempel tidak pernah dikirim ke server. */
export function CurlPaste({ onFill }: { onFill: (p: Partial<ParsedCurl> & { response?: string }) => void }) {
  const [note, setNote] = useState<{ ok: boolean; text: string }>()
  const [text, setText] = useState('')
  const [res, setRes] = useState('')
  return (
    <details className="tip" open>
      <summary>Fill in from cURL</summary>
      <div className="stack" style={{ paddingTop: '.7rem' }}>
        <label className="f"><span>cURL command</span><textarea className="code" style={{ minHeight: '4.5rem' }} value={text} spellCheck={false} onChange={(e) => {
          setText(e.target.value)
          if (!e.target.value.trim()) return setNote(undefined)
          try { const p = parseCurl(e.target.value); onFill(p); setNote({ ok: true, text: `Filled in: ${p.method} ${p.path}. Tokens and data are not saved.` }) } catch (err) { setNote({ ok: false, text: (err as Error).message }) }
        }} /><small>In the browser: F12 → Network → right-click the request → Copy → Copy as cURL.</small></label>
        {note && <p className={`msg ${note.ok ? 'ok' : 'bad'}`} role="status">{note.text}</p>}
        {note?.ok && <label className="f"><span>Sample response <span className="quiet small">(optional)</span></span><textarea className="code" style={{ minHeight: '4.5rem' }} value={res} spellCheck={false} onChange={(e) => { setRes(e.target.value); const s = shapeText(e.target.value); if (s) onFill({ response: s }) }} />
          <small>{res.trim() && !shapeText(res) ? 'This is not valid JSON.' : 'Paste the JSON. Only field names and types are saved.'}</small></label>}
      </div>
    </details>
  )
}

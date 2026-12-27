'use client'
import Link from 'next/link'
import { useState } from 'react'
import type { PustakaItem, PustakaPreview } from '@/modules/pustaka-import'
import { PROMPT } from '@/modules/pustaka-prompt'
import { send } from './api'
import { Dialog, Problem, useAction } from './ui'

const TAG = { new: 'New', fill: 'Updated', same: 'Same', skip: 'Can’t save' } as const
type Done = { saved: number; items: PustakaItem[] }

/** Import hasil prompt AI. Tanpa `app`, aplikasinya dibaca dari berkas. */
export function ImportPustaka({ app }: { app?: { id: number; name: string } }) {
  const [open, setOpen] = useState(false)
  const [texts, setTexts] = useState<string[]>([])
  const [plan, setPlan] = useState<PustakaPreview>()
  const [keys, setKeys] = useState<Set<string>>(new Set())
  const [done, setDone] = useState<Done>()
  const [copied, setCopied] = useState(false)
  const { run, error, busy } = useAction()
  const reset = () => { setPlan(undefined); setTexts([]); setDone(undefined) }
  const toggle = (list: string[], on: boolean) => setKeys((k) => { const n = new Set(k); for (const x of list) if (on) n.add(x); else n.delete(x); return n })
  const line = (x: PustakaItem) => <><span>{x.name}</span>{x.tech && x.tech !== x.name && <> <code className="quiet">{x.tech.endsWith(` · ${x.name}`) ? x.tech.slice(0, -x.name.length - 3) : x.tech}</code></>} <span className={`tag${x.status === 'skip' ? ' warn' : ''}`}>{TAG[x.status]}</span>{x.adds.length > 0 && <span className="quiet"> {x.adds.join(', ')}</span>}
    {x.notes.length > 0 && <ul className="path">{x.notes.slice(0, 8).map((n, i) => <li key={i}>{n}</li>)}{x.notes.length > 8 && <li>and {x.notes.length - 8} more</li>}</ul>}</>
  const shown = plan?.items.filter((x) => x.status !== 'same' || x.notes.length) ?? []
  const groups = [...new Set(shown.map((x) => x.group))]
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Import pustaka.json</button>
      {open && <Dialog title="Import pustaka.json" onClose={() => { setOpen(false); reset() }}>
        {done ? <div className="stack"><p className="msg ok" role="status">{done.saved} items saved.</p>
          {done.items.length > 0 && <details open><summary>Needs a look ({done.items.length})</summary><ul className="plain small">{done.items.map((x) => <li key={x.key}>{x.group}: {line(x)}</li>)}</ul></details>}

          <div className="row">{plan?.app && <Link className="btn primary" href={`/isi?app=${plan.app.id}`} onClick={() => { setOpen(false); reset() }}>Next: screenshots</Link>}<button type="button" onClick={reset}>Import another file</button></div></div>
          : !plan ? <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(() => send<PustakaPreview>('POST', '/api/imports/pustaka/preview', { appId: app?.id, texts }), (p) => { setPlan(p); setKeys(new Set(p.items.filter((x) => x.status === 'new' || x.status === 'fill').map((x) => x.key))) }) }}>
            <p style={{ margin: 0 }}>{app && <>Goes into <strong>{app.name}</strong>. </>}Nothing is saved until you confirm.</p>
            <label className="f"><span>File</span><input type="file" required multiple accept=".json" onChange={async (e) => setTexts(await Promise.all([...(e.target.files ?? [])].map((f) => f.text())))} /><small>You can pick several. Existing data is never overwritten.</small></label>
            <details><summary>Don’t have the file?</summary><div className="stack" style={{ paddingTop: '.6rem' }}><p className="small quiet" style={{ margin: 0 }}>Run this prompt with an AI in the app’s code. The file appears in the pustaka-export folder.</p><div><button type="button" onClick={() => void navigator.clipboard.writeText(PROMPT).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy prompt'}</button></div></div></details>
            <Problem error={error} />
            <div><button className="primary" disabled={busy || !texts.length}>{busy ? 'Reading…' : 'Preview'}</button></div>
          </form>
          : <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(() => send<Done>('POST', '/api/imports/pustaka/apply', { appId: app?.id, texts, keys: [...keys] }), setDone) }}>
            {plan.warning && <p className="msg">{plan.warning}</p>}
            {plan.bad.length > 0 && <details className="msg"><summary>{plan.bad.length} rows could not be read and were skipped</summary><ul className="path">{plan.bad.map((b, i) => <li key={i}>{b}</li>)}</ul></details>}
            {plan.unknown.length > 0 && <details><summary>{plan.unknown.length} things the AI was not sure about</summary><ul className="plain small">{plan.unknown.map((u, i) => <li key={i}>{u.about}{u.reason && `: ${u.reason}`} {u.source && <code className="quiet">{u.source}</code>}</li>)}</ul></details>}
            {plan.items.length > shown.length && <p className="quiet" style={{ margin: 0 }}>{plan.items.length - shown.length} items are already up to date.</p>}
            {groups.map((g) => { const list = shown.filter((x) => x.group === g), can = list.filter((x) => x.status === 'new' || x.status === 'fill').map((x) => x.key); return (
              <fieldset key={g}><legend>{g} ({list.length})</legend>
                {can.length > 1 && <label className="row small"><input type="checkbox" checked={can.every((k) => keys.has(k))} onChange={(e) => toggle(can, e.target.checked)} />Select all</label>}
                {list.map((x) => <label key={x.key} className="row small" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><input type="checkbox" disabled={!can.includes(x.key)} checked={keys.has(x.key)} onChange={(e) => toggle([x.key], e.target.checked)} /><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{line(x)}</span></label>)}
              </fieldset>) })}
            {!shown.length && <p>Nothing to save.</p>}
            <Problem error={error} />
            <div className="row"><button className="primary" disabled={busy || !keys.size}>{busy ? 'Saving, big files take a few minutes…' : `Save ${keys.size} selected`}</button><button type="button" disabled={busy} onClick={reset}>Change file</button></div>
          </form>}
      </Dialog>}
    </>
  )
}

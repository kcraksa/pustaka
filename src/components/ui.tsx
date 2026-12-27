'use client'
import { ChevronDown, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { createPortal } from 'react-dom'
import type { Usage } from '@/modules/usages'
import { ApiError, forget, send } from './api'

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal() }, [])
  // React meneruskan event lewat pohon komponen, jadi dialog di dalam dialog tidak boleh menutup induknya.
  // Portal: form di dalam dialog tidak boleh bersarang di form induknya.
  return createPortal(
    <dialog ref={ref} aria-label={title} onClose={(e) => { e.stopPropagation(); onClose() }} onCancel={(e) => e.stopPropagation()} onSubmit={(e) => e.stopPropagation()}>
      <div className="row between" style={{ marginBottom: '1rem' }}><h2 style={{ margin: 0 }}>{title}</h2><button type="button" className="icon" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
      {children}
    </dialog>,
    document.body,
  )
}

export function Problem({ error }: { error: unknown }) {
  if (!error) return null
  const e = error as ApiError
  const usages: Usage[] | undefined = e.details?.usages
  return (
    <div className="msg bad" role="alert">
      {e.message}
      {!!usages?.length && <ul className="path">{usages.slice(0, 20).map((u, i) => <li key={i}><a href={u.href}>{u.label}</a>: {u.how}</li>)}</ul>}
      {e.code === 'STALE_VERSION' && <> <button type="button" className="link" onClick={() => location.reload()}>Reload</button></>}
    </div>
  )
}

/** Menjalankan satu aksi ke server: status sibuk, pesan gagal, lalu menyegarkan halaman. */
export function useAction() {
  const router = useRouter()
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const [refreshing, start] = useTransition()
  const run = async <T,>(fn: () => Promise<T>, after?: (r: T) => void) => {
    setBusy(true)
    setError(undefined)
    try {
      const r = await fn()
      forget()
      after?.(r)
      start(() => router.refresh())
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  return { run, error, busy: busy || refreshing, setError }
}

export function ArchiveButton({ kind, id, version, archived, label = 'Archive' }: { kind: string; id: number; version: number; archived?: boolean; label?: string }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const { run, error, busy } = useAction()
  if (archived) return <span className="row"><button disabled={busy} onClick={() => run(() => send('POST', `/api/${kind}/${id}/restore`, { version }))}>Restore</button><Problem error={error} /></span>
  return (
    <>
      <button type="button" className="danger" onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <Dialog title="Archive this?" onClose={() => setOpen(false)}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(() => send('POST', `/api/${kind}/${id}/archive`, { version, reason }), () => setOpen(false)) }}>
            <p>It will be hidden, not deleted.</p>
            <label className="f"><span>Reason</span><input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={500} placeholder="e.g. this button is gone" /></label>
            <Problem error={error} />
            <button className="primary" disabled={busy}>Archive</button>
          </form>
        </Dialog>
      )}
    </>
  )
}

/** Aksi yang jarang dipakai, supaya tombol utamanya menonjol. */
export function Menu({ label = 'More', children }: { label?: string; children: React.ReactNode }) {
  return (
    <details className="menu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false }} onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.open = false }}>
      <summary className="btn">{label}<ChevronDown size={15} /></summary><div>{children}</div>
    </details>
  )
}

export const Unknown = () => <span className="quiet">Unknown</span>

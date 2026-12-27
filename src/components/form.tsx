'use client'
import { Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import { fieldsOf, KINDS, type Field, type Kind } from '@/modules/kinds'
import { type Option, options, send } from './api'
import { CurlPaste } from './curl'
import { Dialog, Problem, useAction } from './ui'

const low = (s: string) => s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())

/** Yang sudah diketik di kolom cari tidak perlu diketik ulang di form baru. */
function guess(kind: Kind, typed: string): Record<string, string> {
  const t = typed.trim(), api = t.match(/^(?:(GET|POST|PUT|PATCH|DELETE)\s+)?(\/\S*)$/i)
  if (!t) return {}
  if (kind === 'endpoints' && api) return { path: api[2], ...(api[1] && { method: api[1].toUpperCase() }) }
  if (kind === 'screens' && t.startsWith('/')) return { route: t }
  return { [fieldsOf(kind).some((f) => f.name === 'label') ? 'label' : 'name']: t }
}

/** Kolom pilihan yang bisa dicari, dan bisa membuat data baru tanpa meninggalkan form. */
export function Picker({ kind, value, onChange, label, filter = '', initial, required, load, disabled }: {
  kind?: Kind; value: number | null; onChange: (id: number | null, o?: Option) => void; label: string
  /** Penyaring daftar, misalnya "tableId=3". */
  filter?: string
  /** Isi awal form saat membuat data baru. */
  initial?: Record<string, unknown>
  required?: boolean; load?: () => Promise<Option[]>; disabled?: boolean
}) {
  const id = useId()
  const [items, setItems] = useState<Option[]>()
  const [failed, setFailed] = useState(false)
  const [text, setText] = useState<string>()
  const [at, setAt] = useState(0)
  const [creating, setCreating] = useState<string>()
  const input = useRef<HTMLInputElement>(null)
  const fetchItems = () => (load ? load() : options(kind!, filter)).then((o) => { setItems(o); setFailed(false) }, () => setFailed(true))
  useEffect(() => { void fetchItems() }, [kind, filter]) // eslint-disable-line react-hooks/exhaustive-deps
  // Pilihan tunggal tidak perlu ditanyakan.
  const only = required && !value && items?.length === 1 && (kind === 'apps' || kind === 'services') ? items[0] : undefined
  useEffect(() => { if (only) onChange(only.id, only) }, [only]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = text !== undefined
  const words = (text ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const found = (items ?? []).filter((o) => words.every((w) => o.display.toLowerCase().includes(w))).slice(0, 60)
  // Menunggu daftarnya dulu, supaya yang mengetik cepat tidak membuat data ganda.
  const canCreate = !!kind && kind !== 'markers' && (!!items || failed)
  const count = found.length + (canCreate ? 1 : 0)
  const choose = (i: number) => {
    if (i < found.length) onChange(found[i].id, found[i])
    else if (canCreate) setCreating(text ?? '')
    setText(undefined)
  }
  const shown = value ? (items?.find((o) => o.id === value)?.display ?? (items ? 'Archived item' : 'Loading…')) : ''
  return (
    <div className="pick">
      <input
        ref={input} role="combobox" aria-label={label} aria-expanded={open} aria-controls={`${id}-l`} aria-autocomplete="list" aria-activedescendant={open && count ? `${id}-${at}` : undefined}
        autoComplete="off" required={required && !value} disabled={disabled} placeholder={failed ? 'Could not load' : 'Type to search'} value={text ?? shown}
        onFocus={() => { setText(''); setAt(0) }} onClick={() => text === undefined && setText('')} onBlur={() => setText(undefined)} onChange={(e) => { setText(e.target.value); setAt(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) setText(''); else setAt((n) => (n + (e.key === 'ArrowDown' ? 1 : count - 1)) % Math.max(count, 1)) }
          else if (e.key === 'Enter' && open) { e.preventDefault(); choose(at) }
          else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setText(undefined) }
          else if (e.key === 'Backspace' && !text && value && !required) onChange(null)
        }}
      />
      {open && (
        <ul id={`${id}-l`} role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {!items && <li>{failed ? 'Could not load' : 'Loading…'}</li>}
          {items && !found.length && <li className="quiet">No match</li>}
          {found.map((o, i) => <li key={o.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)} onClick={() => { choose(i); input.current?.blur() }}>{o.display}</li>)}
          {canCreate && <li id={`${id}-${found.length}`} role="option" aria-selected={at === found.length} onMouseEnter={() => setAt(found.length)} onClick={() => { choose(found.length); input.current?.blur() }}><strong>+ New {low(KINDS[kind].label)}</strong>{text?.trim() && <span className="quiet">: {text.trim()}</span>}</li>}
        </ul>
      )}
      {creating !== undefined && (
        <Dialog title={`New ${low(KINDS[kind!].label)}`} onClose={() => setCreating(undefined)}>
          <EntityForm kind={kind!} initial={{ ...Object.fromEntries(new URLSearchParams(filter)), ...guess(kind!, creating), ...initial }} onSaved={(r) => { setCreating(undefined); void fetchItems(); onChange(r.id, r as Option) }} />
        </Dialog>
      )}
    </div>
  )
}

export function FieldInput({ f, value, onChange, filter, initial }: { f: Field; value: unknown; onChange: (v: unknown) => void; filter?: string; initial?: Record<string, unknown> }) {
  const v = (value ?? '') as string
  const common = { value: v, required: f.required, maxLength: f.max ?? (f.type === 'url' ? 500 : 200), onChange: (e: { target: { value: string } }) => onChange(e.target.value) }
  const control =
    f.type === 'ref' ? <Picker kind={f.ref} label={f.label} value={Number(value) || null} onChange={onChange} required={f.required} filter={filter} initial={initial} />
    : f.type === 'area' ? <textarea {...common} className={(f.max ?? 0) > 2000 ? 'code' : undefined} />
    : f.type === 'select' ? <select value={v} required={f.required} onChange={common.onChange}><option value="">Choose</option>{f.options!.map((o) => <option key={o}>{o}</option>)}</select>
    : <input {...common} type={f.type === 'number' ? 'number' : f.type === 'url' ? 'url' : 'text'} />
  // Bukan <label> untuk pilihan: klik di daftarnya akan diteruskan browser ke kolom isian.
  const Tag = f.type === 'ref' ? 'div' : 'label'
  return <Tag className="f"><span>{f.label}{!f.required && <span className="quiet small"> (optional)</span>}</span>{control}{f.hint && <small>{f.hint}</small>}</Tag>
}

type Err = { httpStatus: number | string; meaning: string; userSees: string | null }

/** Satu form untuk semua data sederhana; isinya mengikuti daftar field di modules/kinds.ts. */
export function EntityForm({ kind, initial = {}, onSaved }: { kind: Kind; initial?: Record<string, unknown>; onSaved: (row: { id: number; [k: string]: unknown }) => void }) {
  const editing = typeof initial.id === 'number'
  const [data, setData] = useState<Record<string, unknown>>(initial)
  const [errors, setErrors] = useState<Err[]>((initial.errors as Err[]) ?? [])
  const { run, error, busy } = useAction()
  const fields = fieldsOf(kind).filter((f) => !(editing && f.fixed))
  const existing = (error as { details?: { existing?: { id: number; display: string } } })?.details?.existing
  // Yang wajib di depan; sisanya bisa menyusul, jadi tidak menakuti di awal.
  const optional = !editing && kind !== 'apps' ? fields.filter((f) => !f.required) : []
  const folded = optional.length > 1 ? optional : []
  const input = (f: Field) => <FieldInput key={f.name} f={f} value={data[f.name]} filter={f.ref === 'modules' ? `appId=${data.appId ?? 0}` : undefined} onChange={(v) => setData((d) => ({ ...d, [f.name]: v }))} />
  const filled = folded.filter((f) => data[f.name]).map((f) => f.label)
  const setErr = (i: number, patch: Partial<Err>) => setErrors((l) => l.map((x, n) => (n === i ? { ...x, ...patch } : x)))
  const errorList = kind === 'endpoints' && (
        <fieldset>
          <legend>Errors</legend>
          {errors.map((x, i) => (
            <div key={i} className="stack" style={{ gap: '.4rem' }}>
              <div className="row"><input aria-label="HTTP code" type="number" min={100} max={599} required value={x.httpStatus} onChange={(e) => setErr(i, { httpStatus: e.target.value })} style={{ width: 90 }} /><button type="button" className="danger" onClick={() => setErrors((l) => l.filter((_, n) => n !== i))}>Remove</button></div>
              <input aria-label="Meaning" placeholder="Meaning" required maxLength={500} value={x.meaning} onChange={(e) => setErr(i, { meaning: e.target.value })} />
              <input aria-label="What the user sees" placeholder="What the user sees" maxLength={500} value={x.userSees ?? ''} onChange={(e) => setErr(i, { userSees: e.target.value })} />
            </div>
          ))}
          <div><button type="button" onClick={() => setErrors((l) => [...l, { httpStatus: 400, meaning: '', userSees: '' }])}>Add error</button></div>
        </fieldset>
      )
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault()
      const body = { ...Object.fromEntries(fields.map((f) => [f.name, data[f.name] ?? null])), ...(kind === 'endpoints' && { errors }) }
      void run(() => (editing ? send('PATCH', `/api/${kind}/${initial.id}`, { ...body, version: initial.version }) : send('POST', `/api/${kind}`, body)), onSaved)
    }}>
      {kind === 'endpoints' && <CurlPaste onFill={(p) => setData((d) => ({ ...d, ...p, label: d.label || p.label }))} />}
      {fields.filter((f) => !folded.includes(f)).map(input)}
      {folded.length > 0 && <details className="tip"><summary>More details <span className="quiet">(optional{filled.length > 0 && `, filled: ${filled.join(', ')}`})</span></summary><div className="stack" style={{ paddingTop: '.7rem' }}>{folded.map(input)}{errorList}</div></details>}
      {!folded.length && errorList}
      <Problem error={error} />
      {existing && !editing && <button type="button" onClick={() => onSaved(existing)}>Use the existing one: {existing.display}</button>}
      <button className="primary" disabled={busy} style={{ justifySelf: 'start' }}>{busy ? 'Saving…' : 'Save'}</button>
    </form>
  )
}

export function EntityButton({ kind, initial, label, goTo, primary }: { kind: Kind; initial?: Record<string, unknown>; label: string; goTo?: string; primary?: boolean }) {
  const [open, setOpen] = useState(false)
  const router = useRouter()
  return (
    <>
      <button type="button" className={primary ? 'primary' : undefined} onClick={() => setOpen(true)}>{primary && <Plus size={16} />}{label}</button>
      {open && <Dialog title={label} onClose={() => setOpen(false)}><EntityForm kind={kind} initial={initial} onSaved={(r) => { setOpen(false); if (goTo) router.push(goTo.replace(':id', String(r.id))) }} /></Dialog>}
    </>
  )
}

/** Tambah beberapa nama sekaligus tanpa membuka dialog; dipakai untuk role dan modul sebuah aplikasi. */
export function QuickAdd({ kind, appId, label, placeholder, onAdded }: { kind: 'app-roles' | 'modules'; appId: number; label: string; placeholder: string; onAdded?: (r: { id: number; name: string }) => void }) {
  const [text, setText] = useState('')
  const { run, error, busy } = useAction()
  const names = text.split(',').map((s) => s.trim()).filter(Boolean)
  const add = () => names.length > 0 && void run(async () => { for (const name of names) { const r = await send('POST', `/api/${kind}`, { appId, name }); onAdded?.(r) } }, () => setText(''))
  // Bukan <form>: komponen ini juga tampil di dalam form lain.
  return (
    <div className="stack" style={{ gap: '.4rem' }}>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input style={{ flex: 1 }} aria-label={label} placeholder={placeholder} maxLength={400} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
        <button type="button" disabled={busy || !names.length} onClick={add}><Plus size={15} />{label}</button>
      </div>
      <Problem error={error} />
    </div>
  )
}

export type RoleAccess = { appRoleId: number; access: 'yes' | 'no' }
const ACCESS = [['yes', 'Yes'], ['no', 'No'], ['', 'Not sure']] as const
export function RoleInputs({ appId, roles, value, onChange }: { appId: number; roles: { id: number; name: string }[]; value: RoleAccess[]; onChange: (v: RoleAccess[]) => void }) {
  const id = useId()
  const [added, setAdded] = useState<{ id: number; name: string }[]>([])
  const list = [...roles, ...added.filter((a) => !roles.some((r) => r.id === a.id))]
  return <>
    {!list.length && <p className="quiet small" style={{ margin: 0 }}>This app has no roles.</p>}
    {list.map((r) => {
      const now = value.find((v) => v.appRoleId === r.id)?.access ?? ''
      return (
        <div key={r.id} className="row between" role="radiogroup" aria-label={r.name}><span>{r.name}</span>
          <span className="seg">{ACCESS.map(([v, t]) => <label key={v}><input type="radio" name={`${id}-${r.id}`} checked={now === v} onChange={() => onChange([...value.filter((x) => x.appRoleId !== r.id), ...(v ? [{ appRoleId: r.id, access: v }] : [])])} /><span className={v || undefined}>{t}</span></label>)}</span>
        </div>
      )
    })}
    <QuickAdd kind="app-roles" appId={appId} label="Add role" placeholder="Role name" onAdded={(r) => setAdded((l) => [...l, r])} />
  </>
}

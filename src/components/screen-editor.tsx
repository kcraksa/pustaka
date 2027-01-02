'use client'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { Trace } from '@/modules/graph'
import { MARKER_KINDS, TRIGGERS } from '@/modules/kinds'
import type { Found } from '@/modules/page-shot'
import { AddShot, hintKey, type ShotSetup } from './add-shot'
import { send } from './api'
import { Picker, RoleInputs, type RoleAccess } from './form'
import { MarkerDetail, type MarkerView } from './marker-detail'
import { MarkList, Shot, type Mark, type Pos } from './shot'
import { flatten, NodeDetail, TraceView } from './trace-view'
import { ArchiveButton, Problem, useAction } from './ui'

export type EditMarker = {
  id?: number; version?: number; shape: 'area' | 'point'; kind: keyof typeof MARKER_KINDS; label: string; description: string | null; testId: string | null; matchText: string | null
  /** Akan diarsipkan begitu versi yang sedang dicek dipakai. */
  leaving?: boolean
  field: { validationText: string | null; requestName: string | null; columnId: number | null } | null
  usages: { endpointId: number | null; triggerType: keyof typeof TRIGGERS }[]; roles: RoleAccess[]
}
type Version = { id: number; versionNo: number; width: number; height: number; createdAt: string; source: string; marks: Mark[] }
type Props = {
  screen: { id: number; name: string; appId: number; route: string }; current: Version | null; review: Version | null; older: Version[]
  markers: Record<number, EditMarker>; views: Record<number, MarkerView>; traces: Record<number, Trace>; roles: { id: number; name: string }[]; canEdit: boolean; setup: ShotSetup
  /** Di jalur “Isi Pustaka”: langkah yang sedang dikerjakan. */
  guide?: 'shot' | 'marks'; url?: string
}

function MarkerForm({ screenId, appId, versionId, start, pos, onPos, roles, onDone }: { screenId: number; appId: number; versionId: number; start: EditMarker; pos: Pos; onPos: (p: Pos) => void; roles: { id: number; name: string }[]; onDone: (id: number, label: string) => void }) {
  const [m, setM] = useState(start)
  const set = (p: Partial<EditMarker>) => setM((x) => ({ ...x, ...p }))
  const { run, error, busy } = useAction()
  const field = m.field ?? { validationText: null, requestName: null, columnId: null }
  const access = <RoleInputs appId={appId} roles={roles} value={m.roles} onChange={(r) => set({ roles: r })} />
  const setField = (p: Partial<typeof field>) => set({ field: { ...field, ...p } })
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault()
      const body = { shape: m.shape, kind: m.kind, label: m.label, description: m.description, testId: m.testId, matchText: m.matchText, roles: m.roles, usages: m.usages.filter((u) => u.endpointId), field: m.kind === 'field' ? field : null, position: { versionId, ...pos } }
      void run(() => (m.id ? send('PATCH', `/api/markers/${m.id}`, { ...body, version: m.version }) : send('POST', '/api/markers', { ...body, screenId })), (r) => onDone(r.id, m.label))
    }}>
      <label className="f"><span>Name</span><input required maxLength={200} autoFocus={!m.id} value={m.label} onChange={(e) => set({ label: e.target.value })} /></label>
      <label className="f"><span>Type</span><select value={m.kind} onChange={(e) => set({ kind: e.target.value as EditMarker['kind'] })}>{Object.entries(MARKER_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      {m.kind === 'field' && <fieldset><legend>Field</legend>
        <label className="f"><span>Validation</span><input maxLength={1000} value={field.validationText ?? ''} onChange={(e) => setField({ validationText: e.target.value })} placeholder="e.g. a number from 0 to 25" /></label>
        <label className="f"><span>Name in the request</span><input maxLength={200} value={field.requestName ?? ''} onChange={(e) => setField({ requestName: e.target.value })} /></label>
        <div className="f"><span>Saved in column</span><Picker kind="columns" label="Saved in column" value={field.columnId} onChange={(columnId) => setField({ columnId })} /></div>
      </fieldset>}
      <fieldset><legend>APIs it calls</legend>
        {m.usages.map((u, i) => (
          <div key={i} className="stack" style={{ gap: '.4rem' }}>
            <Picker kind="endpoints" label={`API ${i + 1}`} required value={u.endpointId} onChange={(endpointId) => set({ usages: m.usages.map((x, k) => (k === i ? { ...x, endpointId } : x)) })} />
            <div className="row"><select aria-label={`When API ${i + 1} is called`} value={u.triggerType} onChange={(e) => set({ usages: m.usages.map((x, k) => (k === i ? { ...x, triggerType: e.target.value as 'click' } : x)) })}>{Object.entries(TRIGGERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <button type="button" className="danger" onClick={() => set({ usages: m.usages.filter((_, k) => k !== i) })}>Remove</button></div>
          </div>
        ))}
        <div><button type="button" onClick={() => set({ usages: [...m.usages, { endpointId: null, triggerType: m.kind === 'section' ? 'load' : 'click' }] })}>Link an API</button></div>

      </fieldset>
      <label className="f"><span>What it does</span><textarea maxLength={1000} value={m.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></label>
      {roles.length > 0 && <fieldset><legend>Who can use it</legend>{access}</fieldset>}
      <details><summary>More options</summary><div className="stack" style={{ paddingTop: '.6rem' }}>{!roles.length && access}
        <label className="f"><span>data-testid</span><input maxLength={200} value={m.testId ?? ''} onChange={(e) => set({ testId: e.target.value })} /><small>Finds this element in new screenshots.</small></label>
        <label className="f"><span>Text on the page</span><input maxLength={200} value={m.matchText ?? ''} onChange={(e) => set({ matchText: e.target.value })} /><small>Used when there is no data-testid.</small></label>
        <div className="row">{(m.shape === 'area' ? (['x', 'y', 'w', 'h'] as const) : (['x', 'y'] as const)).map((k) => <label key={k} className="f"><span>{{ x: 'Left %', y: 'Top %', w: 'Width %', h: 'Height %' }[k]}</span><input type="number" step="0.01" min={0} max={100} style={{ width: 92 }} value={pos[k]} onChange={(e) => onPos({ ...pos, [k]: Number(e.target.value) })} /></label>)}</div>
      </div></details>
      <Problem error={error} />
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save marker'}</button>
    </form>
  )
}

export function ScreenEditor({ screen, current, review, older, markers, views, traces, roles, canEdit, setup, guide, url }: Props) {
  const router = useRouter()
  const q = useSearchParams()
  const [editing, setEditing] = useState(guide === 'marks' || q.get('edit') === '1')
  const [replacing, setReplacing] = useState(guide === 'shot')
  const [saved, setSaved] = useState('')
  const [hints, setHints] = useState<Found[]>([])
  const [showHints, setShowHints] = useState(true)
  const [selected, setSelected] = useState<number | undefined>(Number(q.get('marker')) || (!guide && q.get('edit') !== '1' && !review ? current?.marks[0]?.id ?? (Number(Object.keys(views)[0]) || undefined) : undefined))
  const [traceId, setTraceId] = useState<string>()
  const [fresh, setFresh] = useState<(Pos & { shape: 'area' | 'point'; hint?: Found }) | null>(null)
  const [moved, setMoved] = useState<Record<number, Pos>>({})
  const [oldId, setOldId] = useState<number>()
  const { run, error, busy } = useAction()

  const work = canEdit && (review || editing) ? (review ?? current) : null
  const select = (id?: number) => { setSaved(''); setTraceId(undefined); setSelected(id); setFresh(null); const p = new URLSearchParams(q); if (id) p.set('marker', String(id)); else p.delete('marker'); window.history.replaceState(null, '', `?${p}`) }
  const workId = work?.id
  useEffect(() => { try { setHints(workId ? JSON.parse(sessionStorage.getItem(hintKey(workId)) ?? '[]') : []) } catch { setHints([]) } }, [workId])
  const marksOf = (v: Version) => (v === work ? v.marks.map((m) => ({ ...m, ...moved[m.id] })) : v.marks)
  const workMarks = work ? marksOf(work) : []
  const chosen = work ? workMarks.find((m) => m.id === selected) : undefined
  const loose = Object.values(markers).filter((m) => !m.leaving && !(work ?? review ?? current)?.marks.some((x) => x.id === m.id))
  // Tanda tanpa posisi yang dipilih: klik berikutnya di gambar menempatkannya, lalu lanjut ke tanda sesudahnya.
  const placing = work && !fresh ? loose.find((m) => m.id === selected) : undefined
  const place = (p: Pos, shape: 'area' | 'point') => {
    const m = placing!, next = loose[loose.indexOf(m) + 1] ?? loose.find((x) => x !== m)
    void run(() => send('PATCH', `/api/markers/${m.id}`, { version: m.version, shape, position: { versionId: work!.id, x: p.x, y: p.y, w: p.w, h: p.h } }), () => { select(next?.id); setSaved(m.label) })
  }
  const done = (id: number, label: string) => { setMoved((m) => { const { [id]: _, ...rest } = m; return rest }); select(); setSaved(label) }
  // Yang sudah ditandai tidak diusulkan lagi.
  const open = showHints ? hints.filter((h) => !workMarks.some((m) => (h.testId && markers[m.id]?.testId === h.testId) || (Math.abs(m.x - h.x) < 1.5 && Math.abs(m.y - h.y) < 1.5))) : []
  const shot = (v: Version, edit: boolean) => (
    <Shot versionId={v.id} width={v.width} height={v.height} alt={`Screenshot of ${screen.name}, version ${v.versionNo}`} marks={marksOf(v)} selected={selected} onSelect={select}
      {...(edit && { hints: open, onHint: (i: number) => { const h = open[i]; if (busy) return; if (placing) return place(h, 'area'); select(); setFresh({ x: h.x, y: h.y, w: h.w, h: h.h, shape: 'area', hint: h }) }, draft: fresh ?? undefined, onDraw: (p: Pos, shape: 'area' | 'point') => { if (busy) return; if (placing) return place(p, shape); select(); setFresh({ ...p, shape }) }, onMove: (id: number, p: Pos) => { setMoved((m) => ({ ...m, [id]: p })); select(id) } })} />
  )
  const unsaved = Object.keys(moved).length
  const old = older.find((v) => v.id === oldId)
  const unconfirmed = review?.marks.filter((m) => m.notFound).length ?? 0
  const shownVersion = old ?? current
  const viewed = !work && selected ? views[selected] : undefined
  const reading = !work && !guide && !review
  const traceItems = viewed?.usages.filter(u=>traces[u.endpointId]).map((u,i)=>({id:`u${i}`,from:{title:viewed.label,sub:screen.name},trace:traces[u.endpointId]})) ?? []
  const traceNode = traceId ? flatten(traceItems).byKey.get(traceId) : undefined
  return (
    <>
      {canEdit && current && guide !== 'shot' && <div className="row">
        {!review && !guide && <button type="button" className={editing ? undefined : 'primary'} onClick={() => { setEditing(!editing); setFresh(null); setMoved({}) }}>{editing ? 'Done editing' : 'Edit markers'}</button>}
        {!replacing && <button type="button" onClick={() => setReplacing(true)}>Replace screenshot</button>}
      </div>}
      {!current && !canEdit && <p className="msg">No screenshot yet.</p>}
      {canEdit && (!current || replacing) && <AddShot screen={screen} setup={setup} url={url} title={current ? 'Replace screenshot' : 'Add a screenshot'} onCancel={current && !guide ? () => setReplacing(false) : undefined} onDone={() => { setReplacing(false); setEditing(true); if (guide === 'shot') router.replace(`/isi?screen=${screen.id}`) }} />}

      {review && <div className="msg stack">
        <strong>Version {review.versionNo} needs a check</strong>
        <span>Move the markers that shifted and archive the ones that are gone.{unconfirmed > 0 && ` ${unconfirmed} not found automatically.`}</span>
        {canEdit && <div className="row"><button type="button" className="primary" disabled={busy || unsaved > 0} onClick={() => run(() => send('POST', `/api/screen-versions/${review.id}/publish`), () => select())}>Use this version</button>{unsaved > 0 && <span className="small">Save the {unsaved} moved {unsaved === 1 ? 'marker' : 'markers'} first.</span>}</div>}
        <Problem error={error} />
      </div>}

      {(current || review || loose.length > 0) && <div className={reading ? "cols reader-page-mode" : "cols"}>
        <div className="stack">
          {!reading && loose.length > 0 && <section className="card stack" aria-label="Not placed yet"><h3 style={{ margin: 0 }}>Not placed yet ({loose.length})</h3>
            <p className="small quiet" style={{ margin: 0 }}>{work ? 'Pick one, then click its place on the image.' : current || review ? 'Click Edit markers to place them.' : 'Add a screenshot to place them.'}</p>
            <ul className="marks">{loose.map((m) => <li key={m.id}><button type="button" aria-pressed={m.id === selected} onClick={() => select(m.id)}>{m.label}</button></li>)}</ul></section>}
          {review && canEdit ? <>
            <div style={{ display: 'grid', gap: '.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
              <div><h3>Version {current?.versionNo}, in use</h3>{current && shot(current, false)}</div>
              <div><h3>Version {review.versionNo}, new</h3>{shot(review, true)}</div>
            </div>
          </> : shownVersion && (reading ? <div className="reader-viewport">{shot(shownVersion,false)}</div> : shot(shownVersion, !!work))}
          {work && <p className="small quiet" style={{ margin: 0 }}>{hints.length > 0 ? 'Click a dashed box to mark it, or draw your own.' : 'Draw a box over a button or field.'} {hints.length > 0 && <><button type="button" className="link" onClick={() => setShowHints(!showHints)}>{showHints ? 'Hide suggestions' : 'Show suggestions'}</button> · </>} <button type="button" className="link" onClick={() => { setSelected(undefined); setFresh({ x: 40, y: 40, w: 20, h: 10, shape: 'area' }) }}>Add without drawing</button></p>}
          {reading ? <section className="reader-marker-list"><h3>Buttons & fields</h3>{[...(shownVersion?.marks??[]).map(m=>({id:m.id,n:m.n,label:m.label,placed:true})),...Object.values(markers).filter(m=>m.id!==undefined&&!m.leaving&&!shownVersion?.marks.some(x=>x.id===m.id)).map(m=>({id:m.id!,n:null,label:m.label,placed:false}))].map(m=><button type="button" className="reader-marker" key={m.id} aria-pressed={m.id===selected} onClick={()=>select(m.id)}><span className="reader-marker-number">{m.n??'–'}</span><span><strong>{m.label}</strong><small>{views[m.id]?MARKER_KINDS[views[m.id].kind]:''}{!m.placed?' · Not placed':''}</small></span><span className="quiet small">{views[m.id]?.usages.length??0} APIs</span></button>)}</section> : <MarkList marks={work ? workMarks : shownVersion ? marksOf(shownVersion) : []} selected={selected} onSelect={select} />}
          {!work && older.length > 0 && <label className="row small"><span>Version</span><select value={oldId ?? ''} onChange={(e) => setOldId(Number(e.target.value) || undefined)}><option value="">{current?.versionNo} (in use)</option>{older.map((v) => <option key={v.id} value={v.id}>{v.versionNo}, {v.createdAt}</option>)}</select></label>}
        </div>
        <aside className="card follow">
          {work && fresh ? <><h2>New marker</h2><MarkerForm key={fresh.hint ? `usulan-${fresh.hint.x}-${fresh.hint.y}` : 'new'} screenId={screen.id} appId={screen.appId} versionId={work.id} roles={roles} pos={fresh} onPos={(p) => setFresh({ ...fresh, ...p })} onDone={done} start={{ shape: fresh.shape, kind: fresh.hint?.kind ?? 'button', label: fresh.hint?.label ?? '', description: '', testId: fresh.hint?.testId ?? '', matchText: fresh.hint && fresh.hint.label.length < 80 ? fresh.hint.label : '', field: null, usages: [], roles: [] }} /><p style={{ marginTop: '.75rem' }}><button type="button" onClick={() => setFresh(null)}>Cancel</button></p></>
            : work && chosen ? <>
              <div className="row between"><h2>{chosen.n}. {chosen.label}</h2><ArchiveButton kind="markers" id={chosen.id} version={markers[chosen.id].version!} /></div>
              {chosen.notFound && <p className="msg">Not found automatically. Save it if the place is right, or archive it.</p>}
              {/* Versi ikut di key: setelah tersimpan, form memuat nomor versi terbaru. */}
              <MarkerForm key={`${chosen.id}-${markers[chosen.id].version}`} screenId={screen.id} appId={screen.appId} versionId={work.id} roles={roles} start={markers[chosen.id]} pos={{ x: chosen.x, y: chosen.y, w: chosen.w, h: chosen.h }} onPos={(p) => setMoved((m) => ({ ...m, [chosen.id]: p }))} onDone={done} />
            </>
            : placing ? <div className="stack"><div className="row between"><h2 style={{ margin: 0 }}>{placing.label}</h2><ArchiveButton kind="markers" id={placing.id!} version={placing.version!} /></div>
              <p className="msg info" role="status">{busy ? 'Saving…' : 'Click its place on the image.'}</p>
              {placing.matchText && <p style={{ margin: 0 }}>Text on the page: <strong>{placing.matchText}</strong></p>}
              {placing.description && <p className="quiet" style={{ margin: 0 }}>{placing.description}</p>}
              {!review && <Problem error={error} />}</div>
            : viewed ? <><h2>{viewed.label}</h2><MarkerDetail m={viewed} traces={Object.fromEntries(Object.entries(traces).map(([k, t]) => [k, t.root]))} /></>
            : <p className="quiet" style={{ margin: 0 }}>{work ? 'Pick a marker to edit it, or draw a new one.' : 'Click a number on the screenshot.'}</p>}
          {saved && !fresh && !chosen && <p className="msg ok" role="status" style={{ marginTop: '.85rem' }}>“{saved}” saved.</p>}
        </aside>
      </div>}
      {viewed && viewed.usages.length > 0 && <section className="panel" aria-label="Behind the scenes"><header><h2>Behind the scenes: {viewed.label}</h2></header>
        <TraceView items={traceItems} selected={traceId} onSelect={setTraceId} />{traceNode && <div className="reader-full-detail"><h3>{traceNode.title}</h3><NodeDetail n={traceNode}/></div>}</section>}
    </>
  )
}

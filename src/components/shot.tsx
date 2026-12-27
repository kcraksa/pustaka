'use client'
import { useRef, useState } from 'react'

export type Pos = { x: number; y: number; w: number; h: number }
export type Mark = Pos & { id: number; n: number; label: string; shape: 'area' | 'point'; notFound?: boolean; dim?: boolean }

const clamp = (v: number, max = 100) => Math.min(Math.max(v, 0), Math.max(max, 0))
const round = (p: Pos): Pos => ({ x: +p.x.toFixed(2), y: +p.y.toFixed(2), w: +p.w.toFixed(2), h: +p.h.toFixed(2) })

/**
 * Tanda adalah elemen HTML di atas gambar, posisinya dalam persen.
 * Mode edit: tarik di area kosong membuat kotak, klik membuat titik, tarik tanda untuk menggeser.
 */
export function Shot({ versionId, width, height, alt, marks, selected, onSelect, draft, onDraw, onMove, hints = [], onHint }: {
  versionId: number; width: number; height: number; alt: string; marks: Mark[]; selected?: number; onSelect?: (id: number) => void
  draft?: Pos & { shape: 'area' | 'point' }
  onDraw?: (p: Pos, shape: 'area' | 'point') => void
  onMove?: (id: number, p: Pos) => void
  /** Tombol dan field yang dikenali saat memotret; diklik untuk ditandai. */
  hints?: (Pos & { label: string })[]; onHint?: (i: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; mark?: Mark; resize?: boolean } | null>(null)
  const [live, setLive] = useState<(Pos & { id?: number }) | null>(null)
  const at = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    return { x: clamp(((e.clientX - r.left) / r.width) * 100), y: clamp(((e.clientY - r.top) / r.height) * 100) }
  }
  const compute = (e: React.PointerEvent): Pos => {
    const d = drag.current!, p = at(e), m = d.mark
    if (!m) return { x: Math.min(d.x, p.x), y: Math.min(d.y, p.y), w: Math.abs(p.x - d.x), h: Math.abs(p.y - d.y) }
    if (d.resize) return { ...pos(m), w: clamp(m.w + p.x - d.x, 100 - m.x) || 1, h: clamp(m.h + p.y - d.y, 100 - m.y) || 1 }
    return { ...pos(m), x: clamp(m.x + p.x - d.x, 100 - m.w), y: clamp(m.y + p.y - d.y, 100 - m.h) }
  }
  const down = (e: React.PointerEvent) => {
    if (!onDraw || e.button !== 0 || (e.target as HTMLElement).closest('.hint')) return
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-mark]')
    drag.current = { ...at(e), mark: el ? marks.find((m) => m.id === Number(el.dataset.mark)) : undefined, resize: !!(e.target as HTMLElement).closest('i') }
    box.current!.setPointerCapture(e.pointerId)
  }
  const up = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const p = at(e), next = compute(e), moved = Math.abs(p.x - d.x) + Math.abs(p.y - d.y) > 0.8
    drag.current = null
    setLive(null)
    if (d.mark) moved ? onMove?.(d.mark.id, round(next)) : onSelect?.(d.mark.id)
    else if (moved && next.w > 0.8 && next.h > 0.8) onDraw!(round(next), 'area')
    else onDraw!(round({ ...p, w: 0, h: 0 }), 'point')
  }
  const style = (p: Pos, shape: string) => (shape === 'point' ? { left: `${p.x}%`, top: `${p.y}%` } : { left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, height: `${p.h}%` })
  return (
    <div ref={box} className={`shot${onDraw ? ' draw' : ''}`} onPointerDown={down} onPointerMove={(e) => drag.current && setLive({ ...compute(e), id: drag.current.mark?.id })} onPointerUp={up} onPointerCancel={() => { drag.current = null; setLive(null) }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/screen-versions/${versionId}/image`} width={width} height={height} alt={alt} draggable={false} />
      {marks.map((m) => (
        <button key={m.id} type="button" data-mark={m.id} title={m.label} aria-label={`${m.n}. ${m.label}${m.notFound ? ', not found' : ''}`} aria-pressed={m.id === selected}
          className={`mark ${m.shape}${m.id === selected ? ' on' : ''}${m.dim ? ' dim' : ''}${m.notFound ? ' lost' : ''}`} style={style(live?.id === m.id ? live : m, m.shape)}
          // Di mode edit klik mouse ditangani pointerup; detail 0 berarti ditekan lewat keyboard.
          onClick={(e) => { if (!onDraw || e.detail === 0) onSelect?.(m.id) }}>
          <b>{m.n}</b>{onDraw && m.shape === 'area' && m.id === selected && <i />}
        </button>
      ))}
      {hints.map((h, i) => <button key={`${h.label}-${i}`} type="button" className="mark hint" title={`Mark: ${h.label}`} aria-label={`Mark: ${h.label}`} style={style(h, 'area')} onClick={() => onHint?.(i)} />)}
      {live && !live.id && <span className="mark on" style={style(live, 'area')} />}
      {draft && !live && <span className={`mark on ${draft.shape}`} style={style(draft, draft.shape)}><b>+</b></span>}
    </div>
  )
}
const pos = (m: Pos): Pos => ({ x: m.x, y: m.y, w: m.w, h: m.h })

export function MarkList({ marks, selected, onSelect }: { marks: Mark[]; selected?: number; onSelect: (id: number) => void }) {
  return <ul className="marks" aria-label="Markers">{marks.map((m) => <li key={m.id}><button type="button" aria-pressed={m.id === selected} className={m.dim ? 'dim' : undefined} onClick={() => onSelect(m.id)}>{m.n}. {m.label}{m.notFound && <span className="tag warn">Not found</span>}</button></li>)}</ul>
}

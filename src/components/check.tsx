'use client'
import { useState } from 'react'
import { send } from './api'
import { Dialog, Problem, useAction } from './ui'

export function CheckButton({ flowId, sides }: { flowId: number; sides: ('FE' | 'BE')[] }) {
  const [open, setOpen] = useState(false)
  const [side, setSide] = useState(sides[0])
  const [source, setSource] = useState('')
  const [note, setNote] = useState('')
  const { run, error, busy } = useAction()
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Mark as checked</button>
      {open && <Dialog title="Mark as checked" onClose={() => setOpen(false)}>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(() => send('POST', `/api/flows/${flowId}/checks`, { side, source, note }), () => setOpen(false)) }}>
          <label className="f"><span>What did you check?</span><select value={side} onChange={(e) => setSide(e.target.value as 'FE')}>{sides.map((s) => <option key={s} value={s}>{s === 'FE' ? 'Frontend: pages and buttons' : 'Backend: APIs and data'}</option>)}</select></label>
          <label className="f"><span>How did you check it?</span><input required maxLength={500} value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. read the code, tried it on staging" /></label>
          <label className="f"><span>Note <span className="quiet small">(optional)</span></span><textarea maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <Problem error={error} />
          <button className="primary" disabled={busy}>Mark as checked</button>
        </form>
      </Dialog>}
    </>
  )
}

'use client'
export default function Error({ reset }: { reset: () => void }) {
  return <div className="card"><h1>This page failed to load</h1><p style={{ marginTop: '.75rem' }}>Nothing was changed.</p><button className="primary" onClick={reset}>Try again</button></div>
}

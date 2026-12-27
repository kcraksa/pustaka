'use client'
import { useState } from 'react'
import type { Trace } from '@/modules/graph'
import { flatten, NodeDetail, TraceView } from './trace-view'

export function TracePanel({ trace }: { trace: Trace }) {
  const [id, setId] = useState<string>()
  const items = [{ id: 't', trace }]
  const node = id ? flatten(items).byKey.get(id) : undefined
  return <><TraceView items={items} selected={id} onSelect={setId} />{node && <div style={{ borderTop: '1px solid var(--line)' }}><NodeDetail n={node} /></div>}</>
}

import { expect, it } from 'vitest'
import { flatten, type TraceItem } from '@/components/trace-view'

const api = (n: number) => ({ truncated: false, root: { key: `/E${n}`, kind: 'endpoint' as const, title: `API ${n}`, sub: '', behind: false, children: [{ key: `/E${n}/s1`, kind: 'read' as const, title: 'Baca', sub: 't', behind: false, children: [] }] } })
const item = (id: string, title: string, n: number, lit = false): TraceItem => ({ id, from: { title, sub: 'Layar' }, lit, trace: api(n) })

it('layar dan API yang sama digambar sekali, semua panahnya tetap ada', () => {
  const r = flatten([item('m1.0', '1. Data', 1), item('m1.1', '1. Data', 2), item('m2.0', '2. Cari', 1, true), item('m2.1', '2. Cari', 1, true)])
  expect(r.nodes.map((n) => n.id)).toEqual(['m1.0', 'm1.0/E1', 'm1.0/E1/s1', 'm1.1/E2', 'm1.1/E2/s1', 'm2.0'])
  expect(r.edges.map((e) => e.id).filter((e) => !e.endsWith('s1'))).toEqual(['m1.0>m1.0/E1', 'm1.0>m1.1/E2', 'm2.0>m1.0/E1'])
  expect(r.nodes.filter((n) => n.lit).map((n) => n.id)).toEqual(['m1.0/E1', 'm1.0/E1/s1', 'm2.0'])
  expect(r.byKey.get('m2.0/E1')?.title).toBe('API 1')
})

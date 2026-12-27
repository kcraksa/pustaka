import { describe, expect, it } from 'vitest'
import { csv } from '@/modules/export'
import { climb, flowsReaching, trace, type Graph, type GStep, type NodeKey } from '@/modules/graph'
import { computeImpact, diffImpact } from '@/modules/impact'
import { schemaFor, traceStepSchema } from '@/modules/kinds'
import { parseSpec } from '@/modules/openapi'
import { normalizePath, parsePathQuery } from '@/modules/path'
import { flowStatus } from '@/modules/status'
import { systemMap } from '@/modules/views'

describe('path', () => {
  it('menyeragamkan parameter, id, host, dan query', () => {
    for (const p of ['/orders/123', '/orders/{id}', '/orders/:id', 'https://x.test/Orders/[id]?a=1', '/orders/${id}/', '/orders/3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90']) expect(normalizePath(p)).toBe('/orders/{}')
    expect(normalizePath('/')).toBe('/')
  })
  it('membaca isian kolom cari', () => {
    expect(parsePathQuery('/cms/*')).toEqual({ method: undefined, key: '/cms' })
    expect(parsePathQuery('post /orders')).toEqual({ method: 'POST', key: '/orders' })
    expect(parsePathQuery('orders.discount')).toBeNull()
    expect(parsePathQuery('diskon')).toBeNull()
  })
})

describe('status flow', () => {
  const d = new Date()
  const f = (fe: boolean, feStale: boolean, be: boolean, beStale: boolean) => flowStatus({ feCheckedAt: fe ? d : null, feStale, beCheckedAt: be ? d : null, beStale })
  it('dihitung dari kedua sisi', () => {
    expect([f(false, false, false, false), f(false, false, true, true), f(true, false, false, false), f(true, false, true, false), f(true, true, false, false), f(true, false, true, true)])
      .toEqual(['Draft', 'Draft', 'Frontend checked', 'Fully checked', 'Recheck needed', 'Recheck needed'])
  })
})

/** E1 dan E2 saling memanggil; E1 mengirim event 1 ke C1; C1 memanggil E3; E3 membaca tabel 1. Layar memakai E1. */
function graph(): Graph {
  const step = (id: number, owner: NodeKey, type: GStep['type'], t: Partial<GStep>): GStep => ({ id, owner, seq: id, type, description: `langkah ${id}`, isAsync: false, onFailure: null, endpointId: null, tableId: null, eventId: null, columnIds: [], ...t })
  const steps = [
    step(1, 'E1', 'call', { endpointId: 2 }), step(2, 'E2', 'call', { endpointId: 1 }), step(3, 'E1', 'publish', { eventId: 1 }),
    step(4, 'C1', 'call', { endpointId: 3 }), step(5, 'E3', 'read', { tableId: 1, columnIds: [1] }), step(6, 'E2', 'read', { tableId: 1 }),
  ]
  const stepsOf = new Map<NodeKey, GStep[]>()
  for (const s of steps) stepsOf.set(s.owner, [...(stepsOf.get(s.owner) ?? []), s])
  const e = (id: number, serviceId: number) => [id, { id, serviceId, label: `Api ${id}`, method: 'GET' as const, path: `/e${id}` }] as const
  return {
    apps: new Map([[1, { id: 1, code: 'a', name: 'A' }]]), services: new Map([1, 2, 3].map((id) => [id, { id, code: `svc${id}`, label: `S${id}`, ownerTeam: `T${id}` }])),
    endpoints: new Map([e(1, 1), e(2, 2), e(3, 3)]), tables: new Map([[1, { id: 1, serviceId: 3, name: 't', label: 'T' }]]),
    columns: new Map([[1, { id: 1, tableId: 1, name: 'c', label: 'C' }], [2, { id: 2, tableId: 1, name: 'd', label: 'D' }]]),
    events: new Map([[1, { id: 1, producerServiceId: 1, name: 'ev', label: 'Ev' }]]), consumers: new Map([[1, { id: 1, eventId: 1, serviceId: 2, subscription: 's' }]]),
    screens: new Map([[1, { id: 1, appId: 1, name: 'Layar', route: '/' }]]),
    markers: new Map([[1, { id: 1, screenId: 1, label: 'Tombol', kind: 'button', validation: null, columnId: null, yes: ['Sales'], no: [] }]]),
    flows: new Map([[1, { id: 1, appId: 1, moduleId: null, name: 'Flow', yes: [], no: [], feChecked: true, steps: [{ id: 1, screenId: 1, markerIds: [] }] }]]),
    usages: [{ markerId: 1, endpointId: 1, trigger: 'click' }], steps, stepsOf,
  }
}

describe('penelusuran', () => {
  it('menurun: berhenti saat melingkar, dan menandai yang di belakang', () => {
    const t = trace(graph(), 1)
    const [call, event] = t.root.children
    expect(call.children.find((c) => c.kind === 'endpoint')).toMatchObject({ stop: 'seen', behind: false })
    expect(event.children[0]).toMatchObject({ kind: 'consumer', behind: true })
    expect(event.children[0].children[0]).toMatchObject({ kind: 'endpoint', behind: true })
    expect(t.truncated).toBe(false)
  })
  it('menurun: memotong di kedalaman 20 dan memberi tahu', () => {
    const g = graph()
    g.endpoints.clear(); g.stepsOf.clear()
    for (let i = 1; i <= 30; i++) {
      g.endpoints.set(i, { id: i, serviceId: 1, label: `${i}`, method: 'GET', path: `/${i}` })
      g.stepsOf.set(`E${i}`, [{ id: i, owner: `E${i}`, seq: 1, type: 'call', description: '', isAsync: false, onFailure: null, endpointId: i + 1, tableId: null, eventId: null, columnIds: [] }])
    }
    expect(trace(g, 1).truncated).toBe(true)
  })
  it('menaik: lewat panggilan dan event, aman untuk lingkaran', () => {
    const hits = climb(graph(), [{ key: 'E3', path: [] }])
    expect([...hits].map(([k, h]) => [k, h.depth])).toEqual([['E3', 1], ['C1', 2], ['E1', 3], ['E2', 4]])
    expect([...flowsReaching(graph(), ['E3'])]).toEqual([1])
  })
})

describe('dampak', () => {
  const item = (entity: 'column' | 'endpoint', entityId: number) => ({ entity, entityId, changeType: 'ubah', note: null })
  it('membedakan langsung, tidak langsung, dan mungkin', () => {
    const rows = Object.fromEntries(computeImpact(graph(), [item('column', 1)]).rows.map((r) => [r.key, r]))
    expect(rows.E3).toMatchObject({ direct: true, maybe: false })
    expect(rows.C1).toMatchObject({ direct: false, maybe: false })
    expect(rows.C1.path.length).toBeGreaterThan(rows.E3.path.length)
    // E2 hanya mencatat tabelnya. Kolom lain di tabel sama tidak mengenai E3.
    const other = computeImpact(graph(), [item('column', 2)]).rows
    expect(other.find((r) => r.key === 'E2')).toMatchObject({ direct: true, maybe: true })
    expect(other.find((r) => r.key === 'E3')).toBeUndefined()
  })
  it('perubahan API: pemanggilnya langsung, API itu sendiri tidak didaftar', () => {
    const rows = computeImpact(graph(), [item('endpoint', 3)]).rows
    expect(rows.find((r) => r.key === 'E3')).toBeUndefined()
    expect(rows.find((r) => r.key === 'C1')).toMatchObject({ direct: true })
    expect(rows.find((r) => r.key === 'M1')).toMatchObject({ direct: false, flows: ['Flow'], roles: ['Sales'] })
  })
  it('selisih menyebut yang baru dan yang hilang', () => {
    const before = computeImpact(graph(), [item('endpoint', 3)])
    const g = graph()
    g.usages = []
    expect(diffImpact(before, computeImpact(g, [item('endpoint', 3)])).removed.map((r) => r.key)).toEqual(['M1'])
  })
  it('peta sistem memisahkan panggilan dan event', () => {
    expect(systemMap(graph()).edges.map((e) => e.id).sort()).toEqual(['a1-call-s1', 's1-call-s2', 's1-event-s2', 's2-call-s1', 's2-call-s3'])
  })
})

describe('isian', () => {
  it('menolak yang wajib kosong dan alamat berbahaya', () => {
    const s = schemaFor('services', 'create')
    expect(() => s.parse({ code: 'x' })).toThrow()
    expect(() => s.parse({ code: 'x', label: '  ' })).toThrow()
    expect(() => s.parse({ code: 'x', label: 'X', repoUrl: 'javascript:alert(1)' })).toThrow()
    expect(s.parse({ code: 'x', label: ' X ' })).toEqual({ code: 'x', label: 'X', ownerTeam: null, repoUrl: null })
  })
  it('patch hanya mengubah yang dikirim dan tidak bisa memindah induk', () => {
    expect(schemaFor('screens', 'patch').parse({ version: 1, name: 'B', appId: 9 })).toEqual({ version: 1, name: 'B' })
    expect(() => schemaFor('screens', 'patch').parse({ name: 'B' })).toThrow()
  })
  it('aturan harus berbentuk If … then … (data lama: Kalau … maka …)', () => {
    const ok = (description: string) => traceStepSchema.safeParse({ type: 'rule', description }).success
    expect([ok('If A, then B'), ok('Kalau A, maka B'), ok('Diskon maksimal 10%')]).toEqual([true, true, false])
  })
})

describe('OpenAPI', () => {
  it('membaca basePath, $ref melingkar, dan membuang contoh', () => {
    const [e] = parseSpec(JSON.stringify({
      openapi: '3.0.0', servers: [{ url: 'https://x.test/v1' }],
      paths: { '/n/{id}': { get: { summary: 'Ambil N', responses: { 200: { content: { 'application/json': { schema: { $ref: '#/components/schemas/N' } } } } } } } },
      components: { schemas: { N: { type: 'object', example: { name: 'Budi asli' }, properties: { example: { type: 'string' }, child: { $ref: '#/components/schemas/N' } } } } },
    }))
    expect(e).toMatchObject({ key: 'GET /v1/n/{}', label: 'Ambil N' })
    expect(e.response).not.toContain('Budi')
    expect(e.response).toContain('"child": "(N)"')
    expect(JSON.parse(e.response!).body.properties.example).toEqual({ type: 'string' })
  })
  it('menolak berkas lain', () => expect(() => parseSpec('{"a":1}')).toThrow())
})

it('CSV tidak bisa menjadi rumus', () => expect(csv([['=1+1', 'a"b']])).toBe('\uFEFF"\'=1+1","a""b"'))

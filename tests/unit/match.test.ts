import { expect, it } from 'vitest'
import { byPrefix, gatewayKey, parseCall, readFiles, routeKey } from '@/modules/pustaka-file'
import { matchMarkers, type Elements } from '@/modules/match'

const el = (o: Partial<Elements[number]>): Elements[number] => ({ kind: 'button', texts: [], names: [], testId: null, row: false, x: 1, y: 1, w: 5, h: 5, ...o })
const m = (id: number, o: object) => ({ id, kind: 'button', testId: null, matchText: null, matchName: null, ...o })
const ids = (r: Map<number, unknown>) => [...r.keys()].sort()

it('testid, lalu name, lalu tulisan', () => {
  const els = [el({ texts: ['Save'], x: 10 }), el({ kind: 'field', texts: ['Email *'], names: ['email'], x: 20 }), el({ kind: 'section', texts: ['Save'], x: 30 })]
  const r = matchMarkers([m(1, { testId: 'a' }), m(2, { matchText: 'save' }), m(3, { kind: 'field', matchText: 'Email' }), m(4, { matchText: 'Tidak ada' })], { a: { x: 50, y: 1, w: 1, h: 1 } }, els)
  expect(ids(r)).toEqual([1, 2, 3])
  expect([r.get(1)!.x, r.get(2)!.x, r.get(3)!.x]).toEqual([50, 10, 20])
})
it('yang meragukan tidak ditebak', () => {
  const two = [el({ texts: ['Save'], x: 10 }), el({ texts: ['Save'], x: 40 })]
  expect(ids(matchMarkers([m(1, { matchText: 'Save' })], {}, two))).toEqual([])
  expect(ids(matchMarkers([m(1, { matchText: 'Save' }), m(2, { matchText: 'Save' })], {}, [two[0]]))).toEqual([])
  // Berulang di baris tabel: baris pertama. Pembungkus dan isinya: satu elemen.
  expect(matchMarkers([m(1, { matchText: 'Save' })], {}, two.map((e) => ({ ...e, row: true }))).get(1)!.x).toBe(10)
  expect(matchMarkers([m(1, { matchText: 'Save' })], {}, [el({ texts: ['Save'], x: 11, w: 1, h: 1 }), el({ texts: ['Save'], x: 10, w: 9 })]).get(1)!.x).toBe(10)
  // Radio memakai name yang sama; tulisannya yang membedakan.
  const radio = [el({ kind: 'field', names: ['size'], texts: ['S'], x: 10 }), el({ kind: 'field', names: ['size'], texts: ['L'], x: 40 })]
  expect(matchMarkers([m(1, { kind: 'field', matchName: 'size', matchText: 'L' })], {}, radio).get(1)!.x).toBe(40)
})
it('berkas dibaca longgar, baris rusak dilewati', () => {
  const f = readFiles([JSON.stringify({ app: { code: 'x' }, screens: [{ name: 'A', route: '/a/:id', markers: [{ label: 'B', kind: 'link' }] }, { name: 'tanpa route' }] }), JSON.stringify({ screens: [{ name: 'A2', route: '/a/{id}', markers: [{ label: 'b', kind: 'other' }, { label: 'C', kind: 'button' }] }] })])
  expect(f.screens).toHaveLength(1)
  expect(f.screens[0].markers.map((x) => [x.label, x.kind])).toEqual([['B', 'other'], ['C', 'button']])
  expect(f.bad).toEqual(['screens[1] tanpa route: route wajib diisi'])
  expect(() => readFiles(['{"openapi":"3.0.0"}'])).toThrow(/OpenAPI/)
  expect(parseCall('post https://x.test/a/12?q=1')).toEqual({ method: 'POST', path: '/a/12', key: '/a/{}' })
  expect(parseCall('GET `${API_URL}/orders/${order.id}/items?x=${y}`')?.path).toBe('/orders/:id/items')
  expect([parseCall('GET {{base}}/a/b')?.path, parseCall('GET: BASE_URL/a')?.path, parseCall('GET a/b')?.path, parseCall('/a')]).toEqual(['/a/b', '/a', '/a/b', null])
  expect(readFiles([JSON.stringify({ screens: [{ name: 'A', route: '/a', markers: [{ label: 'B', usages: ['GET /x', { method: 'POST', url: '/y' }] }] }] })]).screens[0].markers[0].usages.map((u) => u.endpoint)).toEqual(['GET /x', 'POST /y'])
  expect(routeKey('/app#/orders')).not.toBe(routeKey('/app#/units'))
})

it('nama service dari bagian pertama path, tanpa akhiran environment', () => {
  for (const p of ['/order/api/v2/x/:id', '/order-staging/api/v2/x/:id', '/order-uat-010/api/v2/x/:id']) expect(byPrefix(p)).toEqual({ service: 'order', path: '/api/v2/x/:id', gateway: '/order/api/v2/x/:id' })
  expect(gatewayKey('/order-staging/a/:id')).toBe(gatewayKey('/order/a/{x}'))
  expect(['/api/v2/x', '/v1/x', '/orders', '/orders/:id', '/car-rental/api/auth/session'].map(byPrefix)).toEqual([null, null, null, null, null])
  expect(byPrefix('/airport-transfer/v1/city-airports')?.service).toBe('airport-transfer')
})

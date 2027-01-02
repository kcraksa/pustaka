import sharp from 'sharp'
import { afterAll, beforeEach, expect, it } from 'vitest'
import type { CurrentUser } from '@/lib/access'
import { db } from '@/lib/db'
import { archive, patch } from '@/modules/crud'
import { applyPustaka, previewPustaka } from '@/modules/pustaka-import'
import { publishVersion, uploadVersion } from '@/modules/screens'
import { flowStatus } from '@/modules/status'
import { seed } from '../../prisma/seed'

let fe: CurrentUser, viewer: CurrentUser, appId: number
beforeEach(async () => {
  await seed()
  const as = async (name: string) => { const u = await db.user.findFirstOrThrow({ where: { name }, include: { editorOf: true } }); return { ...u, editorAppIds: u.editorOf.map((e) => e.appId) } }
  fe = await as('Editor Frontend'); viewer = await as('Viewer Contoh')
  appId = (await db.app.findFirstOrThrow({ where: { code: 'back-office' } })).id
})
afterAll(() => db.$disconnect())

const front = {
  app: { code: 'back-office', name: 'Back office' }, roles: [{ name: 'Kasir' }],
  screens: [{ name: 'Form retur', route: '/retur/new', markers: [
    { label: 'Kirim retur', kind: 'button', description: 'Mengirim retur', match: { text: 'Submit', name: null }, visibleWhen: 'klik tombol Tambah', usages: [{ service: 'return-service', endpoint: 'POST /returns', trigger: 'submit' }], roles: [{ name: 'Kasir', access: 'yes' }] },
    { label: 'Alasan', kind: 'field', match: { text: 'Reason', name: 'reason' }, field: { validation: 'Wajib', requestName: 'reason', column: 'returns.reason' }, usages: [{ service: null, endpoint: 'GET /entah', trigger: 'load' }] },
  ] }],
  flows: [{ name: 'Retur barang', steps: [{ key: 'a', screen: '/retur/new' }, { key: 'b', screen: '/orders/new' }], branches: [{ from: 'a', condition: 'Ditolak', to: null, result: 'Selesai' }] }, { name: 'Rusak', steps: [{ key: 'a', screen: '/tidak-ada' }] }],
  unknown: [{ about: 'cetak', reason: 'tidak ada kodenya' }],
}
const back = {
  services: [{ code: 'return-service', label: 'Layanan retur' }],
  endpoints: [{ service: 'return-service', method: 'POST', path: '/returns', label: 'Buat retur', request: { reason: 'string' }, errors: [{ httpStatus: 409, meaning: 'Sudah diretur' }], steps: [
    { type: 'rule', description: 'Kalau lewat 7 hari, maka retur ditolak' }, { type: 'call', description: 'Ambil order', endpoint: { service: 'order-service', endpoint: 'GET /orders/:id' } },
    { type: 'write', table: 'returns', columns: ['reason', 'status'] }, { type: 'publish', event: 'return.created' }, { type: 'read', description: 'Query mentah' } ] }],
  tables: [{ service: 'return-service', name: 'returns', label: 'Retur', columns: [{ name: 'reason', label: 'Alasan' }] }],
  consumers: [{ event: 'return.created', service: 'invoice-service', subscription: 'invoice-on-return', steps: [] }],
}
const j = (...o: object[]) => o.map((x) => JSON.stringify(x))
const all = async (texts: string[]) => { const p = await previewPustaka(fe, { appId, texts }); return { p, keys: p.items.filter((x) => x.status === 'new' || x.status === 'fill').map((x) => x.key) } }
const counts = async () => Promise.all([db.service.count(), db.endpoint.count(), db.dbTable.count(), db.dbColumn.count(), db.event.count(), db.eventConsumer.count(), db.appRole.count(), db.screen.count(), db.marker.count(), db.flow.count(), db.traceStep.count(), db.apiUsage.count()])

it('pratinjau tidak menulis apa pun, lalu semuanya tersambung, dan mengulang tidak mengubah apa pun', async () => {
  const before = await counts(), texts = j(front, back)
  const { p, keys } = await all(texts)
  expect(await counts()).toEqual(before)
  expect(p.items.find((x) => x.name === 'Rusak')).toMatchObject({ status: 'skip', notes: ['Page /tidak-ada does not exist yet.'] })
  expect(p.items.find((x) => x.name === 'Form retur')).toMatchObject({ status: 'new', adds: ['2 new markers, 2 API links'.split(', ')].flat() })
  expect(p.unknown).toHaveLength(1)
  const r = await applyPustaka(fe, { appId, texts, keys })
  expect(r.saved).toBe(keys.length)

  const s = await db.screen.findFirstOrThrow({ where: { route: '/retur/new' }, include: { markers: { include: { usages: { include: { endpoint: true } }, field: { include: { column: true } }, roles: true } } } })
  expect(s.markers).toMatchObject([{ label: 'Kirim retur', matchText: 'Submit', description: 'Mengirim retur Appears after klik tombol Tambah.', usages: [{ triggerType: 'submit', endpoint: { path: '/returns', label: 'Buat retur' } }], roles: [{ access: 'yes' }] }, { label: 'Alasan', matchName: 'reason', field: { column: { name: 'reason' } }, usages: [{ endpoint: { path: '/entah' } }] }])
  const steps = await db.traceStep.findMany({ where: { endpoint: { path: '/returns' } }, include: { columns: true }, orderBy: { seq: 'asc' } })
  expect(steps.map((x) => [x.type, x.columns.length])).toEqual([['rule', 0], ['call', 0], ['write', 2], ['publish', 0], ['external', 0]])
  const flow = await db.flow.findFirstOrThrow({ where: { name: 'Retur barang' }, include: { steps: true } })
  expect([flowStatus(flow), flow.steps.length]).toEqual(['Draft', 2])
  expect(await db.eventConsumer.count({ where: { subscription: 'invoice-on-return' } })).toBe(1)

  const after = await counts(), again = await all(texts)
  expect(again.keys).toEqual([])
  await applyPustaka(fe, { appId, texts, keys: p.items.map((x) => x.key) })
  expect(await counts()).toEqual(after)
})

it('frontend dulu, backend menyusul; tulisan orang tidak ditimpa dan arsip tidak dihidupkan', async () => {
  const one = await all(j(front))
  await applyPustaka(fe, { appId, texts: j(front), keys: one.keys })
  expect(await db.endpoint.findFirstOrThrow({ where: { path: '/returns' } })).toMatchObject({ label: 'POST /returns', request: null })
  const m = await db.marker.findFirstOrThrow({ where: { label: 'Kirim retur' } }), f = await db.marker.findFirstOrThrow({ where: { matchName: 'reason' } })
  await patch(fe, 'markers', m.id, { version: m.version, label: 'Tombol kirim', description: 'Tulisan orang' })
  await archive(fe, 'markers', f.id, { version: f.version, reason: 'tidak perlu' })
  const two = await all(j(back, front))
  await applyPustaka(fe, { appId, texts: j(back, front), keys: two.keys })
  expect(await db.endpoint.findFirstOrThrow({ where: { path: '/returns' }, include: { errors: true, steps: true } })).toMatchObject({ label: 'Buat retur', request: expect.stringContaining('reason'), errors: [{ httpStatus: 409 }] })
  expect(await db.service.findFirstOrThrow({ where: { code: 'return-service' } })).toMatchObject({ label: 'Layanan retur' })
  const rows = await db.marker.findMany({ where: { screen: { route: '/retur/new' } }, orderBy: { id: 'asc' } })
  expect(rows).toMatchObject([{ label: 'Tombol kirim', description: 'Tulisan orang' }, { status: 'archived' }])
})

it('hak akses, aplikasi tertukar, rahasia, dan data yang tidak dipilih', async () => {
  await expect(previewPustaka(viewer, { appId, texts: j(front) })).rejects.toMatchObject({ status: 403 })
  const other = await db.app.findFirstOrThrow({ where: { id: { not: appId } } })
  await expect(previewPustaka(fe, { appId: other.id, texts: j(front) })).rejects.toMatchObject({ status: 403 })
  expect((await previewPustaka(fe, { appId, texts: j({ ...front, app: { code: 'lain' } }) })).warning).toContain('lain')
  const leak = j({ endpoints: [{ service: 'order-service', method: 'POST', path: '/bocor', request: { ['pass' + 'word']: 'redacted-test-value' } }] })
  expect((await previewPustaka(fe, { texts: leak })).items[0]).toMatchObject({ status: 'skip', notes: [expect.stringContaining('token or password')] })
  const r = await applyPustaka(fe, { texts: j(back), keys: ['API:return-service post /returns'] })
  expect(r).toMatchObject({ saved: 0, items: [{ status: 'skip', notes: [expect.stringContaining('return-service does not exist yet')] }] })
})

it('screenshot pertama menempatkan yang dikenali; sisanya menunggu, dan versi berikutnya menandai yang hilang', async () => {
  const { keys } = await all(j(front))
  await applyPustaka(fe, { appId, texts: j(front), keys })
  const s = await db.screen.findFirstOrThrow({ where: { route: '/retur/new' } })
  const img = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#abc' } }).png().toBuffer()
  const el = { kind: 'button' as const, texts: ['Submit'], names: [], testId: null, row: false, x: 1, y: 2, w: 3, h: 4 }
  const v1 = await uploadVersion(fe, s.id, img, {}, [el])
  expect(v1.state).toBe('current')
  expect(await db.markerPosition.findMany({ where: { screenVersionId: v1.id }, include: { marker: true } })).toMatchObject([{ x: 1, y: 2, notFound: false, marker: { label: 'Kirim retur' } }])
  const v2 = await uploadVersion(fe, s.id, img, {}, [{ ...el, texts: ['Reason'], kind: 'field', names: ['reason'] }])
  expect(v2.state).toBe('review')
  expect((await db.markerPosition.findMany({ where: { screenVersionId: v2.id }, orderBy: { markerId: 'asc' } })).map((p) => p.notFound)).toEqual([true, false])
  await publishVersion(fe, v2.id)
})

it('service tidak ditulis: diambil dari prefix, sisanya ditampung, dan sambungan tetap utuh saat berkas backend masuk', async () => {
  const usage = (endpoint: string, service: string | null = null) => ({ service, endpoint, trigger: 'click' })
  const f = { screens: [{ name: 'S', route: '/s', markers: [{ label: 'A', kind: 'button', usages: [usage('GET ${API}/shop-staging/api/v2/items/${id}'), usage('GET /shop/api/v2/items/:id'), usage('POST /cart/add'), usage('GET /api/profile/me'), usage('GET /shop/api/v2/stock', 'shop-staging'), usage('GET /toko/api/auth/session'), usage('POST /api/auth/signin', 'api')] }] }], endpoints: [{ service: null, method: 'POST', path: '/cart/add', request: { qty: 'number' }, label: 'Tambah' }] }
  const b = { endpoints: [{ service: 'shop-service', method: 'GET', path: '/api/v2/items/:itemId', label: 'Ambil barang', response: { id: 'number' } }, { service: 'shop-service', method: 'POST', path: '/cart/add', label: 'Tambah ke keranjang' }, { service: 'account', method: 'GET', path: '/api/profile/me', label: 'Profil' }] }
  const load = async () => (await db.marker.findFirstOrThrow({ where: { label: 'A', screen: { route: '/s' } }, include: { usages: { include: { endpoint: { include: { service: true } } }, orderBy: { seq: 'asc' } } } })).usages.map(({ endpoint: e }) => [e.service.code, e.path, e.gatewayPath, e.label])
  const one = await all(j(f)); await applyPustaka(fe, { appId, texts: j(f), keys: one.keys })
  expect(await load()).toEqual([['shop', '/api/v2/items/:id', '/shop/api/v2/items/:id', 'GET /api/v2/items/:id'], ['cart', '/add', '/cart/add', 'Tambah'], ['belum-dipastikan-back-office', '/api/profile/me', null, 'GET /api/profile/me'], ['shop', '/api/v2/stock', '/shop/api/v2/stock', 'GET /api/v2/stock'], ['frontend-back-office', '/toko/api/auth/session', null, 'GET /toko/api/auth/session'], ['frontend-back-office', '/api/auth/signin', null, 'POST /api/auth/signin']])
  const two = await all(j(b)); await applyPustaka(fe, { appId, texts: j(b), keys: two.keys })
  expect(await load()).toEqual([['shop', '/api/v2/items/:id', '/shop/api/v2/items/:id', 'Ambil barang'], ['shop', '/cart/add', '/cart/add', 'Tambah'], ['account', '/api/profile/me', null, 'Profil'], ['shop', '/api/v2/stock', '/shop/api/v2/stock', 'GET /api/v2/stock'], ['frontend-back-office', '/toko/api/auth/session', null, 'GET /toko/api/auth/session'], ['frontend-back-office', '/api/auth/signin', null, 'POST /api/auth/signin']])
  const n = await counts()
  expect((await all(j(f, b))).keys).toEqual([]); await applyPustaka(fe, { appId, texts: j(f, b), keys: one.keys }); expect(await counts()).toEqual(n)

  // Diimport bareng: tidak ada penampung, tidak ada API ganda.
  await seed(); appId = (await db.app.findFirstOrThrow({ where: { code: 'back-office' } })).id; const u = await db.user.findFirstOrThrow({ where: { name: 'Editor Frontend' }, include: { editorOf: true } }); fe = { ...u, editorAppIds: u.editorOf.map((e) => e.appId) }
  const both = await all(j(f, b)); await applyPustaka(fe, { appId, texts: j(f, b), keys: both.keys })
  expect((await load()).map((x) => x[0])).toEqual(['shop-service', 'shop-service', 'account', 'shop-service', 'frontend-back-office', 'frontend-back-office'])
  expect(await db.service.count({ where: { code: { startsWith: 'belum' } } })).toBe(0)
  expect((await previewPustaka(fe, { appId, texts: j({ screens: [{ name: 'S', route: '/s2', markers: [{ label: 'A' }] }] }) })).warning).toContain('no APIs')
})

it('recording: marker references preserve repeated flow actions and first image never replaces an existing version', async () => {
  const texts = j({screens:[{name:'Recorded',route:'/recorded',markers:[{label:'Save',kind:'button',testId:'save'}]}],flows:[{name:'Recorded flow',steps:[{key:'a',screen:'/recorded',label:'Save',markerRefs:['button:test:save']},{key:'b',screen:'/recorded',label:'Save again',markerRefs:['button:test:save']}]}]})
  const {keys}=await all(texts);await applyPustaka(fe,{appId,texts,keys})
  const flow=await db.flow.findFirstOrThrow({where:{name:'Recorded flow'},include:{steps:{orderBy:{seq:'asc'},include:{markers:true}}}})
  expect(flow.steps.map(s=>s.label)).toEqual(['Save','Save again'])
  expect(flow.steps[0].markers).toHaveLength(1)
  expect(flow.steps[0].markers[0].markerId).toBe(flow.steps[1].markers[0].markerId)
  const img=await sharp({create:{width:20,height:20,channels:3,background:'#fff'}}).png().toBuffer()
  const id=flow.steps[0].screenId
  await uploadVersion(fe,id,img,{},[],true)
  await expect(uploadVersion(fe,id,img,{},[],true)).rejects.toThrow(/already exists/)
  expect(await db.screenVersion.count({where:{screenId:id}})).toBe(1)
})

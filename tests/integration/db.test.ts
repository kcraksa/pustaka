import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { CurrentUser } from '@/lib/access'
import { db } from '@/lib/db'
import { archive, create, find, patch } from '@/modules/crud'
import { exportFlow, exportSearch } from '@/modules/export'
import { checkFlow } from '@/modules/flows'
import { loadGraph } from '@/modules/graph'
import { computeImpact, diffImpact, openAnalysis, saveAnalysis } from '@/modules/impact'
import { applyImport, previewImport } from '@/modules/openapi'
import { cleanImage, createToken, publishVersion, tokenUser, uploadVersion } from '@/modules/screens'
import { searchPath, searchWords } from '@/modules/search'
import { flowStatus } from '@/modules/status'
import { saveTraceSteps, traceSteps } from '@/modules/trace-steps'
import { usagesOf } from '@/modules/usages'
import { coverage } from '@/modules/views'
import { seed } from '../../prisma/seed'

let admin: CurrentUser, fe: CurrentUser, be: CurrentUser, viewer: CurrentUser
const as = async (name: string): Promise<CurrentUser> => {
  const u = await db.user.findFirstOrThrow({ where: { name }, include: { editorOf: true } })
  return { ...u, editorAppIds: u.editorOf.map((e) => e.appId) }
}
const ep = (method: 'GET' | 'POST', path: string) => db.endpoint.findFirstOrThrow({ where: { method, path } })
const flowStatusOf = async (name: string) => flowStatus(await db.flow.findFirstOrThrow({ where: { name } }))
const png = () => sharp({ create: { width: 40, height: 30, channels: 3, background: '#abc' } }).png().toBuffer()

beforeEach(async () => {
  await seed()
  ;[admin, fe, be, viewer] = await Promise.all(['Admin Contoh', 'Editor Frontend', 'Editor Backend', 'Viewer Contoh'].map(as))
})
afterAll(() => db.$disconnect())

describe('database', () => {
  it('CHECK menolak jejak yang tidak cocok jenisnya', async () => {
    const e = await ep('GET', '/orders')
    await expect(db.traceStep.create({ data: { endpointId: e.id, seq: 9, type: 'call', description: 'x' } })).rejects.toThrow(/ck_call/)
    await expect(db.traceStep.create({ data: { seq: 9, type: 'rule', description: 'x' } })).rejects.toThrow(/ck_owner/)
  })
  it('foreign key menolak hapus paksa', async () => {
    const t = await db.dbTable.findFirstOrThrow({ where: { name: 'units' } })
    await expect(db.dbTable.delete({ where: { id: t.id } })).rejects.toMatchObject({ code: 'P2003' })
  })
})

describe('UAT-07, 08, 10: API ganda, masih dipakai, saling timpa', () => {
  it('API ganda ditolak dan yang lama ditawarkan', async () => {
    const old = await ep('GET', '/orders/:id')
    await expect(create(admin, 'endpoints', { serviceId: old.serviceId, method: 'GET', path: '/orders/{id}', label: 'Dobel' })).rejects.toMatchObject({ status: 409, code: 'DUPLICATE', details: { existing: { id: old.id } } })
  })
  it('tabel yang dipakai tidak bisa diarsipkan', async () => {
    const t = await db.dbTable.findFirstOrThrow({ where: { name: 'orders' } })
    await expect(archive(admin, 'tables', t.id, { version: t.version, reason: 'coba' })).rejects.toMatchObject({ status: 409, code: 'IN_USE' })
  })
  it('penyimpan kedua ditolak, perubahan pertama utuh', async () => {
    const s = await db.service.findFirstOrThrow({ where: { code: 'order-service' } })
    const out = await Promise.allSettled([patch(fe, 'services', s.id, { version: s.version, label: 'Satu' }), patch(be, 'services', s.id, { version: s.version, label: 'Dua' })])
    expect(out.map((o) => o.status).sort()).toEqual(['fulfilled', 'rejected'])
    const won = out.find((o) => o.status === 'fulfilled') as PromiseFulfilledResult<any>
    expect((await find(db, 'services', s.id)).label).toBe(won.value.label)
    expect(await db.auditLog.count({ where: { entity: 'services', entityId: s.id, action: 'update' } })).toBe(1)
  })
})

describe('UAT-09, 17: hak akses', () => {
  it('viewer dan editor aplikasi lain ditolak server', async () => {
    const s = await db.screen.findFirstOrThrow({ where: { route: '/book' } })
    const svc = await db.service.findFirstOrThrow()
    await expect(patch(viewer, 'services', svc.id, { version: 1, label: 'x' })).rejects.toMatchObject({ status: 403 })
    await expect(patch(fe, 'screens', s.id, { version: s.version, name: 'x' })).rejects.toMatchObject({ status: 403 })
    await expect(uploadVersion(fe, s.id, await png())).rejects.toMatchObject({ status: 403 })
    await expect(create(fe, 'apps', { name: 'x', code: 'x' })).rejects.toMatchObject({ status: 403 })
  })
  it('Dicek FE dan BE mengikuti tim', async () => {
    const f = await db.flow.findFirstOrThrow({ where: { name: 'Melihat tagihan' } })
    await expect(checkFlow(fe, f.id, { side: 'BE', source: 'kode' })).rejects.toMatchObject({ status: 403 })
    await checkFlow(fe, f.id, { side: 'FE', source: 'kode' })
    expect(await flowStatusOf('Melihat tagihan')).toBe('Frontend checked')
    await checkFlow(be, f.id, { side: 'BE', source: 'kode' })
    expect(await flowStatusOf('Melihat tagihan')).toBe('Fully checked')
  })
})

describe('UAT-01, 02: pencarian', () => {
  it('path dan turunannya, tanpa yang mirip', async () => {
    const g = await loadGraph(db)
    const paths = async (q: string) => [...new Set((await searchPath(g, q))!.map((e) => e.path))].sort()
    expect(await paths('/orders')).toEqual(['/orders', '/orders/:id', '/orders/:id/approve'])
    expect((await searchPath(g, 'POST /orders'))!.map((e) => `${e.method} ${e.path}`)).toContain('POST /orders')
    expect(await paths('/sales/*')).toEqual(['/orders']) // lewat path gateway
    expect((await paths('/')).length).toBeGreaterThan(5)
  })
  it('garis bawah dan persen bukan wildcard', async () => {
    const { serviceId } = await ep('GET', '/orders')
    for (const path of ['/a_b/c', '/axb/c']) await create(admin, 'endpoints', { serviceId, method: 'GET', path, label: path })
    expect((await searchPath(await loadGraph(db), '/a_b'))!.map((e) => e.path)).toEqual(['/a_b/c'])
    // Hanya dua data yang memuat "10%": syarat mulai sebuah flow dan sebuah aturan.
    expect((await searchWords('%')).hits.map((h) => h.type)).toEqual(['Flow', 'Rule'])
  })
  it('kata, tabel.kolom, dan kedua jenis pemakai', async () => {
    expect((await searchWords('DISKON')).hits.map((h) => h.type)).toEqual(expect.arrayContaining(['Marker', 'Column', 'Rule']))
    expect((await searchWords('orders.discount')).hits).toMatchObject([{ type: 'Column', tech: 'orders.discount' }])
    const stock = await ep('GET', '/units/:id/stock')
    expect(new Set(usagesOf(await loadGraph(db), 'endpoints', stock.id).map((u) => u.kind))).toEqual(new Set(['layar', 'service']))
  })
})

describe('UAT-06: perlu dicek ulang', () => {
  it('response API mengenai semua flow pemakai; nama biasa tidak', async () => {
    const e = await ep('GET', '/orders/:id')
    const { version } = await patch(be, 'endpoints', e.id, { version: e.version, label: 'Nama baru' })
    expect([await flowStatusOf('Membuat order'), await flowStatusOf('Approval order')]).toEqual(['Fully checked', 'Fully checked'])
    await patch(be, 'endpoints', e.id, { version, response: '{}' })
    expect([await flowStatusOf('Membuat order'), await flowStatusOf('Approval order')]).toEqual(['Recheck needed', 'Recheck needed'])
  })
  it('jejak hanya mengenai BE, termasuk lewat event', async () => {
    const c = await db.eventConsumer.findFirstOrThrow({ where: { subscription: 'invoice-on-order' } })
    await saveTraceSteps(be, { kind: 'event-consumers', id: c.id }, { version: c.version, steps: [] })
    const f = await db.flow.findFirstOrThrow({ where: { name: 'Membuat order' } })
    expect([f.feStale, f.beStale]).toEqual([false, true])
    expect(await flowStatusOf('Approval order')).toBe('Fully checked')
  })
  it('menyimpan tanpa perubahan tidak menandai apa pun', async () => {
    const e = await ep('POST', '/orders')
    const steps = await traceSteps(db, { kind: 'endpoints', id: e.id })
    const saved = await saveTraceSteps(be, { kind: 'endpoints', id: e.id }, { version: e.version, steps })
    expect(saved.steps.map((s) => s.id)).toEqual(steps.map((s) => s.id))
    const f = await db.flow.findFirstOrThrow({ where: { name: 'Membuat order' }, include: { steps: { include: { markers: true, branches: true }, orderBy: { seq: 'asc' } } } })
    await patch(fe, 'flows', f.id, {
      version: f.version, goal: 'Tujuan baru', steps: f.steps.map((s) => ({ key: String(s.id), screenId: s.screenId, label: s.label, markerIds: s.markers.map((m) => m.markerId) })),
      branches: f.steps.flatMap((s) => s.branches.map((b) => ({ from: String(s.id), to: b.toStepId && String(b.toStepId), conditionText: b.conditionText, resultText: b.resultText }))),
    })
    expect(await flowStatusOf('Membuat order')).toBe('Fully checked')
  })
})

describe('UAT-05, 14: screenshot', () => {
  it('posisi tersalin, versi lama tetap dipakai sampai selesai cek, arsip menyusul', async () => {
    const s = await db.screen.findFirstOrThrow({ where: { route: '/orders/new' }, include: { markers: { include: { field: true, usages: true } }, versions: { include: { positions: true } } } })
    const v = await uploadVersion(fe, s.id, await png())
    expect(v.state).toBe('review')
    const pos = await db.markerPosition.findMany({ where: { screenVersionId: v.id } })
    expect(pos.map((p) => [p.markerId, p.x, p.y]).sort()).toEqual(s.versions[0].positions.map((p) => [p.markerId, p.x, p.y]).sort())
    expect(await flowStatusOf('Membuat order')).toBe('Fully checked')

    const gone = s.markers.find((m) => m.label === 'Unit tersedia')!
    await archive(fe, 'markers', gone.id, { version: gone.version, reason: 'Sudah tidak ada di layar' })
    expect((await db.marker.findUniqueOrThrow({ where: { id: gone.id } })).status).toBe('active')
    await publishVersion(fe, v.id)
    expect(await db.marker.findUniqueOrThrow({ where: { id: gone.id } })).toMatchObject({ status: 'archived', archivedReason: 'Sudah tidak ada di layar' })
    expect(await db.screenVersion.count({ where: { screenId: s.id, state: 'current' } })).toBe(1)
    expect(await db.markerField.count({ where: { marker: { screenId: s.id } } })).toBe(3)
    expect(await flowStatusOf('Membuat order')).toBe('Recheck needed')
  })
  it('capture memindah yang ditemukan dan melabeli yang hilang; token hanya untuk aplikasinya', async () => {
    const s = await db.screen.findFirstOrThrow({ where: { route: '/orders/new' }, include: { markers: true } })
    const { token } = await createToken(fe, s.appId, 1)
    const req = new Request('http://x', { headers: { authorization: `Bearer ${token}` } })
    const u = await tokenUser(req, s.id)
    const other = await db.screen.findFirstOrThrow({ where: { route: '/book' } })
    await expect(tokenUser(req, other.id)).rejects.toMatchObject({ status: 403 })
    const v = await uploadVersion(u!, s.id, await png(), { 'start-date': { x: 1, y: 2, w: 3, h: 4 }, unit: { x: 1, y: 2, w: 3, h: 4 }, save: { x: 1, y: 2, w: 3, h: 4 }, 'unit-summary': { x: 1, y: 2, w: 3, h: 4 } })
    const at = async (label: string) => db.markerPosition.findFirstOrThrow({ where: { screenVersionId: v.id, marker: { label } } })
    expect(await at('Simpan')).toMatchObject({ x: 1, y: 2, w: 3, h: 4, notFound: false })
    expect(await at('Diskon')).toMatchObject({ x: 6, y: 48, notFound: true })
    expect((await db.marker.findFirstOrThrow({ where: { label: 'Diskon' } })).status).toBe('active')
    await db.apiToken.updateMany({ data: { expiresAt: new Date(0) } })
    await expect(tokenUser(req, s.id)).rejects.toMatchObject({ status: 401 })
  })
  it('isi file diperiksa dan metadata dibuang', async () => {
    await expect(cleanImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'))).rejects.toMatchObject({ status: 400 })
    await expect(cleanImage(Buffer.alloc(5 * 1024 * 1024 + 1))).rejects.toMatchObject({ status: 413 })
    const { data } = await cleanImage(await sharp(await png()).withExif({ IFD0: { Artist: 'rahasia' } }).jpeg().toBuffer())
    expect((await sharp(data).metadata()).exif).toBeUndefined()
  })
})

describe('UAT-11, 12, 16: dampak', () => {
  it('langsung, tidak langsung, jalur, dan lintas aplikasi', async () => {
    const c = await db.dbColumn.findFirstOrThrow({ where: { name: 'discount' } })
    const r = computeImpact(await loadGraph(db), [{ entity: 'column', entityId: c.id, changeType: 'ubah aturan', note: null }])
    const row = (label: string) => r.rows.find((x) => x.label.includes(label) || x.tech === label)
    expect(row('GET /orders/:id')).toMatchObject({ direct: true, maybe: false })
    expect(row('invoice-service receives')).toMatchObject({ direct: false, maybe: false })
    expect(row('GET /orders')).toMatchObject({ maybe: true })
    expect(row('Form order › Diskon')).toMatchObject({ direct: true })
    expect(r.summary.apps).toEqual(['Back office', 'Web customer'])
  })
  it('analisa tersimpan tidak berubah saat datanya berubah', async () => {
    const e = await ep('GET', '/orders/:id')
    const items = [{ entity: 'endpoint' as const, entityId: e.id, changeType: 'ubah response', note: null }]
    const { id } = await saveAnalysis(viewer, { title: 'ARB', note: null, items })
    const consumer = await db.eventConsumer.findFirstOrThrow({ where: { subscription: 'invoice-on-order' } })
    await saveTraceSteps(be, { kind: 'event-consumers', id: consumer.id }, { version: consumer.version, steps: [] })
    const saved = (await openAnalysis(db, id)).result
    expect(saved.rows.some((r) => r.key === `C${consumer.id}`)).toBe(true)
    expect(diffImpact(saved, computeImpact(await loadGraph(db), items)).removed.map((r) => r.key)).toContain(`C${consumer.id}`)
  })
})

describe('UAT-13: import OpenAPI', () => {
  it('yang hilang ditandai, tidak dihapus; nama biasa tidak ditimpa', async () => {
    const { serviceId } = await ep('GET', '/units/summary')
    const text = JSON.stringify({ openapi: '3.0.0', paths: { '/units/{id}/stock': { get: { summary: 'Stock lookup', responses: { 200: { description: 'ok' } } } }, '/units': { get: { summary: 'Daftar unit', responses: {} } } } })
    const p = await previewImport(serviceId, text)
    expect([p.added.map((x) => x.key), p.changed.map((x) => x.key), p.missing.map((x) => x.key)]).toEqual([['GET /units'], ['GET /units/{}/stock'], ['GET /units/summary']])
    expect(await applyImport(be, { serviceId, text, keys: ['GET /units', 'GET /units/{}/stock', 'GET /units/summary'] })).toEqual({ added: 1, changed: 1, flagged: 1 })
    expect(await ep('GET', '/units/summary')).toMatchObject({ status: 'active', missingInImport: true })
    expect((await db.endpoint.findFirstOrThrow({ where: { pathKey: '/units/{}/stock' } })).label).toBe('Cek stok unit')
  })
})

it('cakupan dan export', async () => {
  const c = coverage(await loadGraph(db))
  expect([c.checked, c.total]).toEqual([3, 6])
  const f = await db.flow.findFirstOrThrow({ where: { name: 'Membuat order' } })
  const text = await exportFlow(f.id, 'md')
  expect(text).toContain('Background')
  expect(text).toContain('Kalau diskon di atas 10%')
  expect(await exportFlow(f.id, 'csv')).toContain('orders.discount')
  expect(await exportSearch('/orders', 'md', {})).toContain('3 of 6 pages')
})

it('token dan password di contoh request ditolak', async () => {
  const e = await ep('GET', '/orders')
  const response = '{"pass' + 'word": "redacted-test-value"}'
  await expect(patch(be, 'endpoints', e.id, { version: e.version, response })).rejects.toMatchObject({ status: 400 })
})

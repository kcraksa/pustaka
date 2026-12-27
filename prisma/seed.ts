/* Data karangan dari contoh di PRD dan FSD. Hanya untuk lokal dan uji: menghapus isi database lebih dulu. */
import sharp from 'sharp'
import type { CurrentUser } from '../src/lib/access'
import { db } from '../src/lib/db'
import { create } from '../src/modules/crud'
import { checkFlow } from '../src/modules/flows'
import type { Kind } from '../src/modules/kinds'
import { uploadVersion } from '../src/modules/screens'
import { saveTraceSteps } from '../src/modules/trace-steps'

type Box = { label: string; x: number; y: number; w: number; h: number; button?: boolean }
export async function fakeScreen(title: string, boxes: Box[]) {
  const W = 1200, H = 760
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="sans-serif"><rect width="100%" height="100%" fill="#f3f4f6"/><rect width="100%" height="64" fill="#27303f"/><text x="32" y="41" fill="#fff" font-size="22">${title}</text>${boxes.map((b) => {
    const [x, y, w, h] = [b.x * W, b.y * H, b.w * W, b.h * H].map((n) => n / 100)
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${b.button ? '#475569' : '#fff'}" stroke="#cbd5e1" stroke-width="2"/><text x="${x + 18}" y="${y + h / 2 + 7}" font-size="20" fill="${b.button ? '#fff' : '#334155'}">${b.label}</text>`
  }).join('')}</svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}

export async function reset() {
  const url = new URL(process.env.DATABASE_URL!)
  if (!['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error('Seed menghapus semua isi database, jadi hanya boleh dijalankan ke database lokal.')
  const tables = await db.$queryRaw<{ name: string }[]>`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name <> '_prisma_migrations'`
  await db.$transaction([db.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0'), ...tables.map((t) => db.$executeRawUnsafe(`DELETE FROM \`${t.name}\``)), db.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1')])
}

export async function seed() {
  await reset()
  const person = (name: string, team: 'frontend' | 'backend' | 'other', isAdmin = false) =>
    db.user.create({ data: { tenantId: 'dev', objectId: name.toLowerCase().replace(/\W+/g, '-'), email: `${name.toLowerCase().replace(/\W+/g, '.')}@contoh.test`, name, team, isAdmin } })
  const admin = await person('Admin Contoh', 'other', true)
  const fe = await person('Editor Frontend', 'frontend')
  const be = await person('Editor Backend', 'backend')
  await person('Viewer Contoh', 'other')
  const me: CurrentUser = { id: admin.id, name: admin.name, email: admin.email, team: 'other', isAdmin: true, editorAppIds: [] }
  const add = async (kind: Kind, body: object) => (await create(me, kind, body)).id

  const back = await add('apps', { name: 'Back office', code: 'back-office', baseUrl: 'https://staging.contoh.test' })
  const web = await add('apps', { name: 'Web customer', code: 'web-customer' })
  // Kedua editor memegang Back office saja, supaya batas antar aplikasi bisa dicoba.
  await db.appEditor.createMany({ data: [fe, be].map((u) => ({ userId: u.id, appId: back })) })

  const modOrder = await add('modules', { appId: back, name: 'Order', orderNo: 1 })
  const modBill = await add('modules', { appId: back, name: 'Tagihan', orderNo: 2 })
  const modShop = await add('modules', { appId: web, name: 'Belanja', orderNo: 1 })
  const sales = await add('app-roles', { appId: back, name: 'Sales' })
  const spv = await add('app-roles', { appId: back, name: 'Supervisor' })
  const adm = await add('app-roles', { appId: back, name: 'Admin' })
  // Web customer sengaja tanpa role: role itu opsional dan berbeda di setiap aplikasi.

  const svcOrder = await add('services', { code: 'order-service', label: 'Layanan order', ownerTeam: 'Tim Order' })
  const svcInv = await add('services', { code: 'inventory-service', label: 'Data unit', ownerTeam: 'Tim Gudang' })
  const svcBill = await add('services', { code: 'invoice-service', label: 'Layanan tagihan', ownerTeam: 'Tim Tagihan' })
  const svcMail = await add('services', { code: 'notification-service', label: 'Layanan notifikasi', ownerTeam: 'Tim Platform' })

  const tOrders = await add('tables', { serviceId: svcOrder, name: 'orders', label: 'Order' })
  const cDiscount = await add('columns', { tableId: tOrders, name: 'discount', label: 'Diskon' })
  const cStatus = await add('columns', { tableId: tOrders, name: 'status', label: 'Status order' })
  const cUnit = await add('columns', { tableId: tOrders, name: 'unit_id', label: 'Unit yang disewa' })
  const cStart = await add('columns', { tableId: tOrders, name: 'start_date', label: 'Tanggal mulai sewa' })
  const tUnits = await add('tables', { serviceId: svcInv, name: 'units', label: 'Unit' })
  const tMaint = await add('tables', { serviceId: svcInv, name: 'maintenances', label: 'Perawatan' })
  const tInvoices = await add('tables', { serviceId: svcBill, name: 'invoices', label: 'Tagihan' })

  const api = (serviceId: number, method: string, path: string, label: string, more: object = {}) => add('endpoints', { serviceId, method, path, label, ...more })
  const create_ = await api(svcOrder, 'POST', '/orders', 'Buat order', {
    gatewayPath: '/sales/orders', request: '{\n  "unitId": "number",\n  "startDate": "date",\n  "discount": "number, 0 sampai 25"\n}', response: '{\n  "id": "number",\n  "status": "pending | approved"\n}',
    errors: [{ httpStatus: 409, meaning: 'Unit sudah disewa di tanggal itu', userSees: 'Pesan “Unit tidak tersedia” di atas form' }, { httpStatus: 422, meaning: 'Isian tidak valid', userSees: 'Pesan di bawah field' }],
  })
  const listOrders = await api(svcOrder, 'GET', '/orders', 'Ambil daftar order')
  const getOrder = await api(svcOrder, 'GET', '/orders/:id', 'Ambil satu order')
  const approve = await api(svcOrder, 'POST', '/orders/:id/approve', 'Setujui order')
  await api(svcOrder, 'GET', '/orders-report', 'Laporan order')
  const summary = await api(svcInv, 'GET', '/units/summary', 'Ambil ringkasan unit')
  const stock = await api(svcInv, 'GET', '/units/:id/stock', 'Cek stok unit')
  const invoices = await api(svcBill, 'GET', '/invoices', 'Ambil daftar tagihan')

  const evCreated = await add('events', { producerServiceId: svcOrder, name: 'order.created', label: 'Order dibuat', topic: 'orders', payload: '{ "orderId": "number" }' })
  const consBill = await add('event-consumers', { eventId: evCreated, serviceId: svcBill, subscription: 'invoice-on-order' })
  const consMail = await add('event-consumers', { eventId: evCreated, serviceId: svcMail, subscription: 'email-on-order' })

  const steps = (kind: 'endpoints' | 'event-consumers', id: number, list: object[]) => saveTraceSteps(me, { kind, id }, { version: 1, steps: list })
  await steps('endpoints', create_, [
    { type: 'call', description: 'Cek stok unit', targetEndpointId: stock, onFailure: 'User melihat “Coba lagi”. Order belum tersimpan.' },
    { type: 'rule', description: 'Kalau diskon di atas 10%, maka order menunggu approval' },
    { type: 'write', description: 'Simpan order', targetTableId: tOrders, columnIds: [cDiscount, cStatus, cUnit, cStart], onFailure: 'User melihat “Order gagal disimpan”. Tidak ada data yang tersimpan.' },
    { type: 'publish', description: 'Beri tahu bahwa order dibuat', targetEventId: evCreated, onFailure: 'Order tetap tersimpan. Dicoba lagi 5 kali, lalu masuk dead-letter.' },
  ])
  await steps('endpoints', listOrders, [{ type: 'read', description: 'Baca semua order', targetTableId: tOrders }])
  await steps('endpoints', getOrder, [{ type: 'read', description: 'Baca satu order', targetTableId: tOrders, columnIds: [cDiscount, cStatus] }])
  await steps('endpoints', approve, [
    { type: 'rule', description: 'Kalau bukan Supervisor, maka approval ditolak' },
    { type: 'write', description: 'Ubah status order', targetTableId: tOrders, columnIds: [cStatus] },
  ])
  await steps('endpoints', summary, [
    { type: 'read', description: 'Hitung unit', targetTableId: tUnits },
    { type: 'read', description: 'Cari unit yang sedang dirawat', targetTableId: tMaint },
    { type: 'rule', description: 'Kalau unit di bengkel, maka tidak dihitung' },
  ])
  await steps('endpoints', stock, [{ type: 'read', description: 'Baca stok unit', targetTableId: tUnits }])
  await steps('endpoints', invoices, [{ type: 'read', description: 'Baca tagihan', targetTableId: tInvoices }])
  await steps('event-consumers', consBill, [
    { type: 'call', description: 'Ambil rincian order', targetEndpointId: getOrder, onFailure: 'Dicoba lagi 3 kali, lalu masuk dead-letter.' },
    { type: 'write', description: 'Buat tagihan', targetTableId: tInvoices },
  ])
  await steps('event-consumers', consMail, [{ type: 'external', description: 'Kirim email konfirmasi lewat penyedia email', onFailure: 'Email tidak terkirim; order tidak terpengaruh.' }])

  type M = Box & { kind?: string; more?: object }
  const screen = async (appId: number, name: string, route: string, items: M[]) => {
    const id = await add('screens', { appId, name, route })
    const v = await uploadVersion(me, id, await fakeScreen(name, items))
    const markers: number[] = []
    for (const { label, x, y, w, h, button, kind, more } of items)
      markers.push(await add('markers', { screenId: id, shape: 'area', kind: kind ?? (button ? 'button' : 'field'), label, position: { versionId: v.id, x, y, w, h }, ...more }))
    return { id, markers }
  }
  const use = (endpointId: number, triggerType: string) => ({ usages: [{ endpointId, triggerType }] })
  const yes = (...ids: number[]) => ids.map((appRoleId) => ({ appRoleId, access: 'yes' }))

  const list = await screen(back, 'Daftar order', '/orders', [
    { label: 'Tabel order', x: 4, y: 24, w: 92, h: 60, kind: 'section', more: { description: 'Semua order terbaru', ...use(listOrders, 'load'), roles: yes(sales, spv, adm) } },
    { label: 'Order baru', x: 80, y: 12, w: 16, h: 8, button: true, more: { description: 'Membuka form order', roles: [...yes(sales, adm), { appRoleId: spv, access: 'no' }] } },
  ])
  const form = await screen(back, 'Form order', '/orders/new', [
    { label: 'Tanggal sewa', x: 6, y: 14, w: 60, h: 12, more: { description: 'Kapan unit mulai disewa', testId: 'start-date', field: { validationText: 'Wajib, tidak boleh sebelum hari ini', requestName: 'startDate', columnId: cStart } } },
    { label: 'Pilih unit', x: 6, y: 31, w: 60, h: 12, more: { description: 'Unit yang siap disewa', testId: 'unit', field: { validationText: 'Wajib', requestName: 'unitId', columnId: cUnit }, ...use(stock, 'type') } },
    { label: 'Diskon', x: 6, y: 48, w: 60, h: 12, more: { description: 'Potongan harga untuk order ini', testId: 'discount', field: { validationText: 'Angka 0 sampai 25', requestName: 'discount', columnId: cDiscount }, roles: yes(sales, adm) } },
    { label: 'Simpan', x: 44, y: 68, w: 22, h: 10, button: true, more: { description: 'Menyimpan order lalu membuka detailnya', testId: 'save', ...use(create_, 'submit'), roles: [...yes(sales, adm), { appRoleId: spv, access: 'no' }] } },
    { label: 'Unit tersedia', x: 72, y: 14, w: 22, h: 29, kind: 'section', more: { description: 'Jumlah unit yang siap disewa sekarang', testId: 'unit-summary', ...use(summary, 'interval') } },
  ])
  const detail = await screen(back, 'Detail order', '/orders/:id', [
    { label: 'Rincian order', x: 4, y: 14, w: 60, h: 60, kind: 'section', more: { description: 'Isi order, termasuk diskon dan statusnya', ...use(getOrder, 'load') } },
    { label: 'Setujui', x: 72, y: 14, w: 22, h: 10, button: true, more: { description: 'Menyetujui order dengan diskon besar', ...use(approve, 'click'), roles: [...yes(spv), { appRoleId: sales, access: 'no' }] } },
  ])
  const bills = await screen(back, 'Daftar tagihan', '/invoices', [{ label: 'Tabel tagihan', x: 4, y: 14, w: 92, h: 70, kind: 'section', more: { ...use(invoices, 'load') } }])
  const shop = await screen(web, 'Pesan unit', '/book', [{ label: 'Pesan sekarang', x: 36, y: 60, w: 28, h: 12, button: true, more: { description: 'Customer membuat order sendiri', ...use(create_, 'submit') } }])
  await screen(web, 'Beranda web', '/', [{ label: 'Banner', x: 4, y: 14, w: 92, h: 30, kind: 'section' }])

  const flow1 = await add('flows', {
    appId: back, moduleId: modOrder, name: 'Membuat order', goal: 'Sales mencatat permintaan sewa dari customer', startCondition: 'Customer meminta unit', endCondition: 'Order tersimpan', roles: yes(sales, adm),
    steps: [{ key: 'a', screenId: list.id, label: null, markerIds: [] }, { key: 'b', screenId: form.id, label: null, markerIds: form.markers }, { key: 'c', screenId: detail.id, label: null, markerIds: [detail.markers[0]] }],
    branches: [{ from: 'b', conditionText: 'Stok kosong', to: 'b', resultText: 'tetap di form' }],
  })
  const flow2 = await add('flows', {
    appId: back, moduleId: modOrder, name: 'Approval order', goal: 'Supervisor memeriksa diskon besar', startCondition: 'Diskon di atas 10%', endCondition: 'Order disetujui atau ditolak', roles: [...yes(spv), { appRoleId: sales, access: 'no' }],
    steps: [{ key: 'a', screenId: detail.id, label: 'Periksa order', markerIds: detail.markers }], branches: [],
  })
  await add('flows', { appId: back, moduleId: modBill, name: 'Melihat tagihan', steps: [{ key: 'a', screenId: bills.id, label: null, markerIds: [] }], branches: [] })
  await add('flows', {
    appId: web, moduleId: modShop, name: 'Pesan dari web sampai diproses', goal: 'Customer memesan di web, lalu Sales memprosesnya di back office',
    steps: [{ key: 'a', screenId: shop.id, label: null, markerIds: [] }, { key: 'b', screenId: list.id, label: 'Sales melihat order masuk', markerIds: [] }], branches: [],
  })
  for (const id of [flow1, flow2]) for (const side of ['FE', 'BE']) await checkFlow(me, id, { side, source: 'Data karangan' })
}

if (process.argv[1]?.endsWith('seed.ts')) {
  process.loadEnvFile?.('.env')
  await seed()
  await db.$disconnect()
  console.log('Data contoh siap.')
}

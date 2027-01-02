import { createHash, randomBytes, randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { z } from 'zod'
import { assertCan, canEditApp, type CurrentUser } from '@/lib/access'
import { db, inTx } from '@/lib/db'
import { AppError, badRequest, conflict, notFound, tooLarge } from '@/lib/errors'
import { audit, markScreen } from './audit'
import { matchMarkers, type Elements } from './match'
import { putImage } from './storage'

export const MAX_UPLOAD = 5 * 1024 * 1024
const pct = z.number().min(0).max(100)
/** Posisi hasil capture: data-testid -> kotak dalam persen. */
export const captureSchema = z.record(z.string().max(200), z.object({ x: pct, y: pct, w: pct, h: pct }))
export type CapturePositions = z.infer<typeof captureSchema>

/** Jenis file diperiksa dari isinya. Ditulis ulang ke WebP, sehingga metadata ikut terbuang. */
export async function cleanImage(input: Buffer) {
  if (input.length > MAX_UPLOAD) throw tooLarge()
  try {
    const img = sharp(input, { limitInputPixels: 60_000_000 })
    const { format } = await img.metadata()
    if (!['png', 'jpeg', 'webp'].includes(format)) throw new Error(format)
    const { data, info } = await img.rotate().webp({ quality: 88 }).toBuffer({ resolveWithObject: true })
    return { data, width: info.width, height: info.height }
  } catch {
    throw badRequest('The file must be a valid PNG, JPEG, or WebP image.')
  }
}

export async function uploadVersion(user: CurrentUser, screenId: number, file: Buffer, capture?: CapturePositions, elements: Elements = [], onlyFirst = false) {
  const screen = await db.screen.findUnique({ where: { id: screenId } })
  if (!screen) throw notFound('Page not found.')
  assertCan(canEditApp(user, screen.appId), 'You are not an editor of this app.')
  if (screen.status === 'archived') throw conflict('ARCHIVED', 'This page is archived.')
  if (onlyFirst && await db.screenVersion.count({where:{screenId}})) throw conflict('DUPLICATE', 'A screenshot already exists; use the page editor to replace it.')
  const image = await cleanImage(file)
  const imageKey = `${randomUUID()}.webp`
  // Sebelum transaksi: bila database gagal, yang tersisa hanya file yatim, bukan versi tanpa gambar.
  await putImage(imageKey, image.data)

  return inTx(async (tx) => {
    // Kunci baris screen, supaya dua upload bersamaan tidak berebut nomor versi.
    await tx.$queryRaw`SELECT id FROM screens WHERE id = ${screenId} FOR UPDATE`
    const versions = await tx.screenVersion.findMany({ where: { screenId }, orderBy: { versionNo: 'desc' }, include: { positions: true } })
    if (onlyFirst && versions.length) throw conflict('DUPLICATE', 'A screenshot already exists; use the page editor to replace it.')
    const current = versions.find((v) => v.state === 'current')
    const markers = await tx.marker.findMany({ where: { screenId, status: 'active' }, select: { id: true, testId: true, shape: true, kind: true, matchText: true, matchName: true } })
    await tx.screenVersion.updateMany({ where: { screenId, state: 'review' }, data: { state: 'old' } })
    await tx.marker.updateMany({ where: { screenId, status: 'active' }, data: { archivedReason: null } })

    const old = new Map(current?.positions.map((p) => [p.markerId, p]))
    const waits = markers.some((m) => old.has(m.id))
    if (current && !waits) await tx.screenVersion.update({ where: { id: current.id }, data: { state: 'old' } })

    const version = await tx.screenVersion.create({
      data: {
        screenId, imageKey, width: image.width, height: image.height, versionNo: (versions[0]?.versionNo ?? 0) + 1, source: capture ? 'capture' : 'manual',
        // Tanpa tanda yang sudah ditempatkan tidak ada posisi yang perlu dicek, jadi langsung dipakai.
        state: waits ? 'review' : 'current',
      },
    })
    const matched = matchMarkers(markers, capture ?? {}, elements)
    const positions = markers.flatMap((m) => {
      const prev = old.get(m.id)
      const found = matched.get(m.id)
      if (found) {
        const p = m.shape === 'point' ? { x: found.x + found.w / 2, y: found.y + found.h / 2, w: 0, h: 0 } : found
        return [{ markerId: m.id, screenVersionId: version.id, ...p, notFound: false }]
      }
      // Tidak ditemukan hanya diberi label; editor yang memutuskan nasibnya.
      return prev ? [{ ...prev, screenVersionId: version.id, notFound: !!capture && !!(m.testId || (elements.length && (m.matchText || m.matchName))) }] : []
    })
    await tx.markerPosition.createMany({ data: positions })
    await audit(tx, user, { appId: screen.appId, entity: 'screens', entityId: screenId, action: 'upload', after: { versionNo: version.versionNo, source: version.source, notFound: positions.filter((p) => p.notFound).length } })
    if (!waits) await markScreen(tx, screenId)
    return version
  })
}

const stateSchema = z.object({ name: z.string().trim().min(1, 'is required').max(100), note: z.string().trim().max(1000).optional() })

export async function addState(user: CurrentUser, screenId: number, file: Buffer, body: unknown) {
  const { name, note } = stateSchema.parse(body)
  const screen = await db.screen.findUnique({ where: { id: screenId } })
  if (!screen) throw notFound('Page not found.')
  assertCan(canEditApp(user, screen.appId), 'You are not an editor of this app.')
  if (screen.status === 'archived') throw conflict('ARCHIVED', 'This page is archived.')
  const image = await cleanImage(file)
  const imageKey = `${randomUUID()}.webp`
  await putImage(imageKey, image.data)
  return inTx(async (tx) => {
    const row = await tx.screenState.create({ data: { screenId, name, note: note || null, imageKey, width: image.width, height: image.height } })
    await audit(tx, user, { appId: screen.appId, entity: 'screens', entityId: screenId, action: 'add-state', after: { name } })
    await markScreen(tx, screenId)
    return row
  })
}

export async function removeState(user: CurrentUser, id: number) {
  return inTx(async (tx) => {
    const row = await tx.screenState.findUnique({ where: { id }, include: { screen: true } })
    if (!row) throw notFound()
    assertCan(canEditApp(user, row.screen.appId), 'You are not an editor of this app.')
    await tx.screenState.delete({ where: { id } })
    await audit(tx, user, { appId: row.screen.appId, entity: 'screens', entityId: row.screenId, action: 'remove-state', before: { name: row.name, note: row.note, imageKey: row.imageKey } })
    await markScreen(tx, row.screenId)
  })
}

export async function publishVersion(user: CurrentUser, id: number) {
  return inTx(async (tx) => {
    const v = await tx.screenVersion.findUnique({ where: { id }, include: { screen: true } })
    if (!v) throw notFound()
    assertCan(canEditApp(user, v.screen.appId), 'You are not an editor of this app.')
    const { count } = await tx.screenVersion.updateMany({ where: { id, state: 'review' }, data: { state: 'current' } })
    if (!count) throw conflict('STALE_VERSION', 'This version is not waiting for a check.')
    await tx.screenVersion.updateMany({ where: { screenId: v.screenId, state: 'current', id: { not: id } }, data: { state: 'old' } })
    await tx.marker.updateMany({
      where: { screenId: v.screenId, status: 'active', archivedReason: { not: null }, positions: { none: { screenVersionId: id } } },
      data: { status: 'archived', archivedAt: new Date(), version: { increment: 1 } },
    })
    await audit(tx, user, { appId: v.screen.appId, entity: 'screens', entityId: v.screenId, action: 'publish', after: { versionNo: v.versionNo } })
    await markScreen(tx, v.screenId)
    return { ...v, state: 'current' as const }
  })
}

const hash = (t: string) => createHash('sha256').update(t).digest('hex')

export async function createToken(user: CurrentUser, appId: number, days: number) {
  assertCan(canEditApp(user, appId), 'You are not an editor of this app.')
  const token = `pustaka_${randomBytes(32).toString('base64url')}`
  const expiresAt = new Date(Date.now() + days * 86_400_000)
  return inTx(async (tx) => {
    const row = await tx.apiToken.create({ data: { userId: user.id, appId, tokenHash: hash(token), expiresAt } })
    await audit(tx, user, { appId, entity: 'api-tokens', entityId: row.id, action: 'create', after: { expiresAt } })
    return { token, expiresAt }
  })
}

/** Token capture hanya dikenal di upload versi. Hak pemiliknya diperiksa lagi setiap kali dipakai. */
export async function tokenUser(req: Request, screenId: number): Promise<CurrentUser | null> {
  const raw = req.headers.get('authorization')?.match(/^Bearer (pustaka_[\w-]+)$/)?.[1]
  if (!raw) return null
  const t = await db.apiToken.findUnique({ where: { tokenHash: hash(raw) }, include: { user: { include: { editorOf: true } } } })
  if (!t || t.expiresAt < new Date()) throw new AppError(401, 'UNAUTHENTICATED', 'The token is not valid or has expired.')
  const screen = await db.screen.findUnique({ where: { id: screenId }, select: { appId: true } })
  if (screen?.appId !== t.appId) throw new AppError(403, 'FORBIDDEN', 'This token is for another app.')
  await db.apiToken.update({ where: { id: t.id }, data: { lastUsedAt: new Date() } })
  const { user } = t
  return { id: user.id, name: user.name, email: user.email, team: user.team, isAdmin: user.isAdmin, editorAppIds: user.editorOf.map((e) => e.appId) }
}

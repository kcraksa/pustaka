import type { EditMarker } from '@/components/screen-editor'
import { fmt } from '@/components/bits'
import { canEditApp, type CurrentUser } from '@/lib/access'
import { db } from '@/lib/db'
import { canOpenWindow, canShoot } from './capture'
import { MARKER_INCLUDE } from './flows'
import { loadGraph } from './graph'
import { markerViews } from './marker-view'

/** Isi halaman layar; dipakai juga oleh jalur pengisian. */
export async function screenPage(id: number, user: CurrentUser) {
  const [s, g] = await Promise.all([
    db.screen.findUnique({ where: { id }, include: { app: true, versions: { orderBy: { versionNo: 'desc' } }, markers: { orderBy: { id: 'asc' }, include: MARKER_INCLUDE }, states: { orderBy: { id: 'asc' } } } }),
    loadGraph(db),
  ])
  if (!s) return null
  const roles = await db.appRole.findMany({ where: { appId: s.appId, status: 'active' }, select: { id: true, name: true }, orderBy: { id: 'asc' } })
  const { views, traces } = await markerViews(g, s.markers)
  const version = (v: (typeof s.versions)[number]) => ({
    id: v.id, versionNo: v.versionNo, width: v.width, height: v.height, createdAt: fmt(v.createdAt), source: v.source,
    // Versi lama tetap menampilkan tanda yang kini sudah diarsipkan.
    marks: s.markers.filter((m) => v.state === 'old' || m.status === 'active').flatMap((m) => { const p = m.positions.find((p) => p.screenVersionId === v.id); return p ? [{ id: m.id, n: 0, label: m.label, shape: m.shape, x: p.x, y: p.y, w: p.w, h: p.h, notFound: p.notFound }] : [] }).map((m, i) => ({ ...m, n: i + 1 })),
  })
  const by = (state: string) => s.versions.filter((v) => v.state === state).map(version)
  const active = s.markers.filter((m) => m.status === 'active')
  const markers = Object.fromEntries(active.map((m): [number, EditMarker] => [m.id, {
    id: m.id, version: m.version, shape: m.shape, kind: m.kind, label: m.label, description: m.description, testId: m.testId, matchText: m.matchText, leaving: !!m.archivedReason, field: m.field && { validationText: m.field.validationText, requestName: m.field.requestName, columnId: m.field.columnId },
    usages: m.usages.map((u) => ({ endpointId: u.endpointId, triggerType: u.triggerType })), roles: m.roles.map((r) => ({ appRoleId: r.appRoleId, access: r.access })),
  }]))
  const { id: appId, version: appVersion, name, code, baseUrl, repoUrl } = s.app
  return {
    s, g, active, traces,
    editor: {
      screen: { id: s.id, name: s.name, appId: s.appId, route: s.route }, current: by('current')[0] ?? null, review: by('review')[0] ?? null, older: by('old'), markers, views, traces, roles,
      canEdit: canEditApp(user, s.appId) && s.status === 'active',
      setup: { app: { id: appId, version: appVersion, name, code, baseUrl, repoUrl }, canShoot, canOpenWindow, isAdmin: user.isAdmin },
    },
  }
}

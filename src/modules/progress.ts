import { db } from '@/lib/db'

/** Layar yang belum selesai diisi, dan apa yang kurang. */
export async function unfinished(appIds: number[]) {
  const rows = await db.screen.findMany({
    where: { status: 'active', appId: { in: appIds } },
    select: { id: true, name: true, route: true, app: { select: { name: true } }, _count: { select: { versions: true, markers: { where: { status: 'active' } }, steps: { where: { flow: { status: 'active' } } } } },
      markers: { where: { status: 'active', archivedReason: null, positions: { none: { screenVersion: { state: { in: ['current', 'review'] } } } } }, select: { id: true } } },
    orderBy: { id: 'desc' },
  })
  return rows.flatMap(({ _count: n, app, markers: loose, ...s }) => {
    const [text, step] = !n.versions ? ['No screenshot', ''] : loose.length ? [`${loose.length} markers to place`, ''] : !n.markers ? ['No markers', ''] : !n.steps ? ['Not in a flow', '&step=flow'] : []
    return text ? [{ ...s, app: app.name, text, href: `/isi?screen=${s.id}${step}` }] : []
  })
}

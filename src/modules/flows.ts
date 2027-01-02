import { z } from 'zod'
import { assertCan, canCheck, type CurrentUser } from '@/lib/access'
import { db, inTx } from '@/lib/db'
import { badRequest, conflict, notFound } from '@/lib/errors'
import { audit } from './audit'

export const checkSchema = z.object({ side: z.enum(['FE', 'BE']), source: z.string().trim().min(1, 'is required').max(500), note: z.string().trim().max(1000).nullish() })

export async function checkFlow(user: CurrentUser, flowId: number, body: unknown) {
  const input = checkSchema.parse(body)
  return inTx(async (tx) => {
    const f = await tx.flow.findUnique({ where: { id: flowId }, include: { _count: { select: { steps: true } } } })
    if (!f) throw notFound()
    assertCan(canCheck(user, f.appId, input.side), `Only this app’s ${input.side === 'FE' ? 'frontend' : 'backend'} editors or an admin can do this.`)
    if (f.status === 'archived') throw conflict('ARCHIVED', 'This flow is archived.')
    if (!f._count.steps) throw badRequest('This flow has no steps to check.')
    const now = new Date()
    const check = await tx.flowCheck.create({ data: { flowId, side: input.side, source: input.source, note: input.note, checkedBy: user.id, checkedAt: now } })
    await tx.flow.update({ where: { id: flowId }, data: input.side === 'FE' ? { feCheckedAt: now, feStale: false } : { beCheckedAt: now, beStale: false } })
    await audit(tx, user, { appId: f.appId, entity: 'flows', entityId: flowId, action: 'check', after: { side: input.side, source: input.source, note: input.note } })
    return check
  })
}

/** Semua isi satu flow, untuk halaman Flow dan export. */
export async function flowDetail(id: number) {
  const f = await db.flow.findUnique({
    where: { id },
    include: {
      app: true, module: true,
      roles: { include: { role: true } },
      checks: { include: { user: { select: { name: true } } }, orderBy: { checkedAt: 'desc' }, take: 10 },
      steps: {
        orderBy: { seq: 'asc' },
        include: {
          branches: true,
          markers: { orderBy: { seq: 'asc' } },
          screen: {
            include: {
              app: true,
              versions: { where: { state: 'current' } },
              states: { orderBy: { id: 'asc' } },
              markers: { where: { status: 'active' }, orderBy: { id: 'asc' }, include: MARKER_INCLUDE },
            },
          },
        },
      },
    },
  })
  if (!f) throw notFound()
  return f
}
export const MARKER_INCLUDE = {
  positions: true,
  roles: { include: { role: true } },
  field: { include: { column: { include: { table: true } } } },
  usages: { orderBy: { seq: 'asc' }, include: { endpoint: { select: { id: true, label: true, method: true, path: true, service: { select: { code: true, label: true } } } } } },
} as const
export type FlowDetail = Awaited<ReturnType<typeof flowDetail>>

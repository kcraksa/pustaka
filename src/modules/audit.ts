import type { Prisma } from '@prisma/client'
import type { CurrentUser } from '@/lib/access'
import type { Tx } from '@/lib/db'
import { flowsReaching, loadGraph, type NodeKey } from './graph'

export const json = (v: unknown) => (v == null ? undefined : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue))

/** Ditulis di transaksi yang sama dengan perubahannya. */
export const audit = (tx: Tx, user: CurrentUser, l: { appId?: number | null; entity: string; entityId: number; action: string; before?: unknown; after?: unknown }) =>
  tx.auditLog.create({ data: { appId: l.appId ?? null, entity: l.entity, entityId: l.entityId, action: l.action, before: json(l.before), after: json(l.after), userId: user.id } })

type Side = 'FE' | 'BE'
/** Yang belum pernah dicek tidak ditandai: statusnya memang belum sampai ke sana. */
export async function markStale(tx: Tx, flowIds: Iterable<number>, sides: Side[]) {
  const ids = [...new Set(flowIds)]
  if (!ids.length) return
  if (sides.includes('FE')) await tx.flow.updateMany({ where: { id: { in: ids }, feCheckedAt: { not: null } }, data: { feStale: true } })
  if (sides.includes('BE')) await tx.flow.updateMany({ where: { id: { in: ids }, beCheckedAt: { not: null } }, data: { beStale: true } })
}

/** Perubahan API atau event berlaku untuk semua flow yang memakainya, langsung maupun lewat service lain. */
export async function markReaching(tx: Tx, keys: NodeKey[], sides: Side[]) {
  if (keys.length) await markStale(tx, flowsReaching(await loadGraph(tx), keys), sides)
}

export async function markScreen(tx: Tx, screenId: number) {
  const steps = await tx.flowStep.findMany({ where: { screenId }, select: { flowId: true } })
  await markStale(tx, steps.map((s) => s.flowId), ['FE'])
}

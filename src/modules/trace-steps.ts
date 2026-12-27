import { assertCan, canEditShared, type CurrentUser } from '@/lib/access'
import { inTx, type Tx } from '@/lib/db'
import { badRequest, conflict, notFound, staleVersion } from '@/lib/errors'
import { audit, markReaching } from './audit'
import { traceSaveSchema } from './kinds'

type Owner = { kind: 'endpoints' | 'event-consumers'; id: number }
const ownerWhere = (o: Owner) => (o.kind === 'endpoints' ? { endpointId: o.id } : { consumerId: o.id })

export async function traceSteps(tx: Tx, o: Owner) {
  const rows = await tx.traceStep.findMany({ where: ownerWhere(o), include: { columns: true }, orderBy: { seq: 'asc' } })
  return rows.map(({ columns, endpointId, consumerId, seq, ...s }) => ({ ...s, columnIds: columns.map((c) => c.columnId) }))
}

/** Seluruh baris disimpan sekaligus. Id baris lama dipertahankan supaya aturan tetap bisa dirujuk. */
export async function saveTraceSteps(user: CurrentUser, o: Owner, body: unknown) {
  assertCan(canEditShared(user))
  const { version, steps } = traceSaveSchema.parse(body)
  return inTx(async (tx) => {
    const bump = { where: { id: o.id, version, status: 'active' as const }, data: { version: { increment: 1 } } }
    const find = { where: { id: o.id }, select: { status: true } }
    const owner = o.kind === 'endpoints' ? await tx.endpoint.findUnique(find) : await tx.eventConsumer.findUnique(find)
    if (!owner) throw notFound()
    if (owner.status === 'archived') throw conflict('ARCHIVED', 'This is archived.')
    const { count } = o.kind === 'endpoints' ? await tx.endpoint.updateMany(bump) : await tx.eventConsumer.updateMany(bump)
    if (!count) throw staleVersion()

    const before = await traceSteps(tx, o)
    const known = new Set(before.map((s) => s.id))
    const kept = steps.flatMap((s) => (s.id ? [s.id] : []))
    if (kept.some((id) => !known.has(id)) || new Set(kept).size !== kept.length) throw badRequest('One of the steps does not belong here.')

    await tx.traceStepColumn.deleteMany({ where: { step: ownerWhere(o) } })
    await tx.traceStep.deleteMany({ where: { ...ownerWhere(o), id: { notIn: kept } } })
    for (const [i, s] of steps.entries()) {
      const touchesTable = s.type === 'read' || s.type === 'write'
      // Tujuan yang tidak cocok dengan jenisnya dibuang; CHECK di database menjaga hal yang sama.
      const data = {
        ...ownerWhere(o), seq: i + 1, type: s.type, description: s.description, onFailure: s.onFailure, isAsync: s.type !== 'publish' && s.isAsync,
        targetEndpointId: s.type === 'call' ? s.targetEndpointId! : null, targetTableId: touchesTable ? s.targetTableId! : null, targetEventId: s.type === 'publish' ? s.targetEventId! : null,
      }
      const alive = { status: 'active' as const }
      const ok = s.type === 'call' ? await tx.endpoint.count({ where: { id: data.targetEndpointId!, ...alive } })
        : touchesTable ? await tx.dbTable.count({ where: { id: data.targetTableId!, ...alive } })
        : s.type === 'publish' ? await tx.event.count({ where: { id: data.targetEventId!, ...alive } }) : 1
      if (!ok) throw badRequest(`Step ${i + 1}: the target does not exist or is archived.`)
      const cols = touchesTable ? [...new Set(s.columnIds)] : []
      if (cols.length && (await tx.dbColumn.count({ where: { id: { in: cols }, tableId: data.targetTableId!, ...alive } })) !== cols.length) throw badRequest(`Step ${i + 1}: a column does not belong to that table.`)
      const row = s.id ? await tx.traceStep.update({ where: { id: s.id }, data }) : await tx.traceStep.create({ data })
      if (cols.length) await tx.traceStepColumn.createMany({ data: cols.map((columnId) => ({ traceStepId: row.id, columnId })) })
    }
    const after = await traceSteps(tx, o)
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      await audit(tx, user, { entity: o.kind, entityId: o.id, action: 'trace', before, after })
      await markReaching(tx, [o.kind === 'endpoints' ? `E${o.id}` : `C${o.id}`], ['BE'])
    }
    return { version: version + 1, steps: after }
  })
}

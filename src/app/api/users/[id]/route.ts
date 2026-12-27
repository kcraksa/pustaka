import { z } from 'zod'
import { assertCan } from '@/lib/access'
import { inTx } from '@/lib/db'
import { badRequest, notFound, staleVersion } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { audit } from '@/modules/audit'

const body = z.object({ version: z.number().int(), team: z.enum(['frontend', 'backend', 'other']), isAdmin: z.boolean(), appIds: z.array(z.number().int().positive()).max(500) })
export const PATCH = route(async ({ req, user, params }) => {
  assertCan(user.isAdmin, 'Only admins can change access.')
  const id = intParam(params.id)
  const { version, appIds, ...data } = body.parse(await req.json())
  if (id === user.id && !data.isAdmin) throw badRequest('You can’t remove your own admin access.')
  return inTx(async (tx) => {
    const before = id && (await tx.user.findUnique({ where: { id }, include: { editorOf: true } }))
    if (!before) throw notFound()
    const { count } = await tx.user.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 } } })
    if (!count) throw staleVersion()
    await tx.appEditor.deleteMany({ where: { userId: id } })
    await tx.appEditor.createMany({ data: [...new Set(appIds)].map((appId) => ({ appId, userId: id })) })
    const brief = (u: { team: string; isAdmin: boolean }, apps: number[]) => ({ team: u.team, isAdmin: u.isAdmin, appIds: apps })
    await audit(tx, user, { entity: 'users', entityId: id, action: 'access', before: brief(before, before.editorOf.map((e) => e.appId)), after: brief(data, appIds) })
  })
})

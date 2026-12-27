import { z } from 'zod'
import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { archive } from '@/modules/crud'
import { isKind } from '@/modules/kinds'

const body = z.object({ version: z.number().int(), reason: z.string().trim().min(1, 'wajib diisi').max(500) })
export const POST = route(async ({ req, user, params }) => {
  const id = intParam(params.id)
  if (!isKind(params.kind) || !id) throw notFound()
  return archive(user, params.kind, id, body.parse(await req.json()))
})

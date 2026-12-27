import { z } from 'zod'
import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { restore } from '@/modules/crud'
import { isKind } from '@/modules/kinds'

const body = z.object({ version: z.number().int() })
export const POST = route(async ({ req, user, params }) => {
  const id = intParam(params.id)
  if (!isKind(params.kind) || !id) throw notFound()
  return restore(user, params.kind, id, body.parse(await req.json()))
})

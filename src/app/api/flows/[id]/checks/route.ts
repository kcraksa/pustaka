import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { checkFlow } from '@/modules/flows'
export const POST = route(async ({ req, user, params }) => {
  const id = intParam(params.id)
  if (!id) throw notFound()
  return checkFlow(user, id, await req.json())
})

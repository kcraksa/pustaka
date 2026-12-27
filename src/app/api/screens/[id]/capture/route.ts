import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { captureScreen } from '@/modules/capture'

export const POST = route(async ({ req, user, params }) => {
  const id = intParam(params.id)
  if (!id) throw notFound()
  return captureScreen(user, id, await req.json())
})

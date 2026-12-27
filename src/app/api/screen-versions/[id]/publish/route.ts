import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { publishVersion } from '@/modules/screens'
export const POST = route(({ user, params }) => {
  const id = intParam(params.id)
  if (!id) throw notFound()
  return publishVersion(user, id)
})

import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { removeState } from '@/modules/screens'

export const DELETE = route(({ user, params }) => {
  const id = intParam(params.id)
  if (!id) throw notFound()
  return removeState(user, id)
})

import { db } from '@/lib/db'
import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { openAnalysis } from '@/modules/impact'
export const GET = route(({ params }) => {
  const id = intParam(params.id)
  if (!id) throw notFound()
  return openAnalysis(db, id)
})

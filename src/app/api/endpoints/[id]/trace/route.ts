import { db } from '@/lib/db'
import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { loadGraph, trace } from '@/modules/graph'
export const GET = route(async ({ params }) => {
  const id = intParam(params.id)
  const g = await loadGraph(db)
  if (!id || !g.endpoints.has(id)) throw notFound()
  return trace(g, id)
})

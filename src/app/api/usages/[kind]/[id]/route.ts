import { db } from '@/lib/db'
import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { loadGraph } from '@/modules/graph'
import { isKind } from '@/modules/kinds'
import { usagesOf } from '@/modules/usages'
export const GET = route(async ({ params, q }) => {
  const id = intParam(params.id)
  if (!isKind(params.kind) || !id) throw notFound()
  const app = intParam(q.get('app'))
  const all = usagesOf(await loadGraph(db), params.kind, id)
  const usages = all.filter((u) => !app || !u.appId || u.appId === app)
  return { usages, elsewhere: all.length - usages.length }
})

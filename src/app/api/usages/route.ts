import { db } from '@/lib/db'
import { badRequest } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { loadGraph } from '@/modules/graph'
import { METHODS } from '@/modules/path'
import { searchPath } from '@/modules/search'
import { coverage } from '@/modules/views'
export const GET = route(async ({ q }) => {
  const method = q.get('method')?.toUpperCase()
  if (method && !METHODS.includes(method as never)) throw badRequest('Unknown method.')
  const g = await loadGraph(db)
  const path = q.get('path') ?? ''
  const endpoints = await searchPath(g, path.startsWith('/') || /\s\/|^http/i.test(path) ? path : `/${path}`, { method, role: q.get('role') || undefined, service: q.get('service') || undefined, screen: intParam(q.get('screen')), app: intParam(q.get('app')) })
  return { endpoints, coverage: coverage(g) }
})

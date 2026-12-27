import { db } from '@/lib/db'
import { intParam, route } from '@/lib/http'
import { loadGraph } from '@/modules/graph'
import { coverage } from '@/modules/views'
export const GET = route(async ({ q }) => {
  const c = coverage(await loadGraph(db))
  const app = intParam(q.get('app'))
  return app ? { ...c, perApp: c.perApp.filter((a) => a.appId === app) } : c
})

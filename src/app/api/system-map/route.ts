import { db } from '@/lib/db'
import { intParam, route } from '@/lib/http'
import { loadGraph } from '@/modules/graph'
import { systemMap } from '@/modules/views'
export const GET = route(async ({ q }) => systemMap(await loadGraph(db), { app: intParam(q.get('app')), module: intParam(q.get('module')), flow: intParam(q.get('flow')), service: intParam(q.get('service')) }))

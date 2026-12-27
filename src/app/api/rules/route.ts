import { db } from '@/lib/db'
import { intParam, route } from '@/lib/http'
import { loadGraph } from '@/modules/graph'
import { rules } from '@/modules/views'
export const GET = route(async ({ q }) => rules(await loadGraph(db), { app: intParam(q.get('app')), flow: intParam(q.get('flow')), screen: intParam(q.get('screen')), service: q.get('service') || undefined, role: q.get('role') || undefined }))

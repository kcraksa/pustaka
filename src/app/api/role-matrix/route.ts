import { db } from '@/lib/db'
import { intParam, route } from '@/lib/http'
import { loadGraph } from '@/modules/graph'
import { roleMatrix } from '@/modules/views'
export const GET = route(async ({ q }) => roleMatrix(await loadGraph(db), await db.appRole.findMany({ where: { status: 'active' }, orderBy: { id: 'asc' } }), intParam(q.get('app'))))

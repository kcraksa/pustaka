import { z } from 'zod'
import { db } from '@/lib/db'
import { route } from '@/lib/http'
import { loadGraph } from '@/modules/graph'
import { computeImpact } from '@/modules/impact'
import { impactItemSchema } from '@/modules/kinds'
const body = z.object({ items: z.array(impactItemSchema).min(1, 'choose at least one change').max(50) })
export const POST = route(async ({ req }) => computeImpact(await loadGraph(db), body.parse(await req.json()).items))

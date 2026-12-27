import { z } from 'zod'
import { db } from '@/lib/db'
import { route } from '@/lib/http'
import { saveAnalysis } from '@/modules/impact'
import { impactItemSchema } from '@/modules/kinds'
const body = z.object({ title: z.string().trim().min(1, 'wajib diisi').max(200), note: z.string().trim().max(10_000).nullish().transform((v) => v || null), items: z.array(impactItemSchema).min(1).max(50) })
export const GET = route(() => db.analysis.findMany({ select: { id: true, title: true, createdAt: true, user: { select: { name: true } } }, orderBy: { id: 'desc' } }))
// Semua yang bisa membaca boleh menyimpan analisa: isinya bukan data sistem, dan PO serta BA membutuhkannya.
export const POST = route(async ({ req, user }) => Response.json(await saveAnalysis(user, body.parse(await req.json())), { status: 201 }))

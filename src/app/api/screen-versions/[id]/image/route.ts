import { db } from '@/lib/db'
import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { getImage } from '@/modules/storage'
export const GET = route(async ({ params }) => {
  const id = intParam(params.id)
  const v = id && (await db.screenVersion.findUnique({ where: { id }, select: { imageKey: true } }))
  if (!v) throw notFound()
  return new Response(new Uint8Array(await getImage(v.imageKey)), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=3600', 'Content-Security-Policy': "default-src 'none'" } })
})

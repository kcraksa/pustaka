import type { CurrentUser } from '@/lib/access'
import { AppError, badRequest, notFound, tooLarge } from '@/lib/errors'
import { errorResponse, intParam } from '@/lib/http'
import { currentUser } from '@/lib/session'
import { elementsSchema } from '@/modules/match'
import { captureSchema, MAX_UPLOAD, tokenUser, uploadVersion } from '@/modules/screens'

/** Satu-satunya API yang menerima token capture, selain sesi login. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = intParam((await ctx.params).id)
    if (!id) throw notFound()
    if (req.headers.get('sec-fetch-site') === 'cross-site') throw new AppError(403, 'FORBIDDEN', 'Requests from other sites are not allowed.')
    const user: CurrentUser | null = (await tokenUser(req, id)) ?? (await currentUser())
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Your session ended. Sign in again.')
    // Ditolak sebelum isi file dibaca ke memori; 1,2 MB untuk posisi, daftar elemen, dan pembungkus form.
    const length = Number(req.headers.get('content-length'))
    if (!length || length > MAX_UPLOAD + 1_200_000) throw tooLarge()
    const form = await req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) throw badRequest('Choose an image first.')
    if (file.size > MAX_UPLOAD) throw tooLarge()
    const positions = form.get('positions')
    const capture = typeof positions === 'string' ? captureSchema.parse(JSON.parse(positions)) : undefined
    const seen = form.get('elements')
    const elements = typeof seen === 'string' ? elementsSchema.parse(JSON.parse(seen)) : undefined
    return Response.json(await uploadVersion(user, id, Buffer.from(await file.arrayBuffer()), capture, elements, form.get('onlyFirst') === '1'), { status: 201 })
  } catch (e) {
    return errorResponse(e)
  }
}

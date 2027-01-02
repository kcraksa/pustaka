import { badRequest, notFound, tooLarge } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { addState, MAX_UPLOAD } from '@/modules/screens'

export const POST = route(async ({ req, user, params }) => {
  const id = intParam(params.id)
  if (!id) throw notFound()
  // Ditolak sebelum isi file dibaca ke memori.
  const length = Number(req.headers.get('content-length'))
  if (!length || length > MAX_UPLOAD + 100_000) throw tooLarge()
  const form = await req.formData()
  const file = form.get('file')
  if (!(file instanceof File)) throw badRequest('Choose an image first.')
  return addState(user, id, Buffer.from(await file.arrayBuffer()), { name: form.get('name'), note: form.get('note') ?? undefined })
})

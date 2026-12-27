import { assertCan, canEditShared } from '@/lib/access'
import { route } from '@/lib/http'
import { importSchema, previewImport } from '@/modules/openapi'
export const POST = route(async ({ req, user }) => {
  assertCan(canEditShared(user))
  const { serviceId, text } = importSchema.parse(await req.json())
  return previewImport(serviceId, text)
})

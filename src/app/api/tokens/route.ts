import { z } from 'zod'
import { route } from '@/lib/http'
import { createToken } from '@/modules/screens'
const body = z.object({ appId: z.number().int().positive(), days: z.number().int().min(1).max(90).default(30) })
export const POST = route(async ({ req, user }) => {
  const { appId, days } = body.parse(await req.json())
  return createToken(user, appId, days)
})

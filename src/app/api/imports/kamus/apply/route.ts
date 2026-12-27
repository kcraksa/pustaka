import { route } from '@/lib/http'
import { applyKamus } from '@/modules/kamus-import'
export const POST = route(async ({ req, user }) => applyKamus(user, await req.json()))

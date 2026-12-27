import { route } from '@/lib/http'
import { applyPustaka } from '@/modules/pustaka-import'
export const POST = route(async ({ req, user }) => applyPustaka(user, await req.json()))

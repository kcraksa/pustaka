import { route } from '@/lib/http'
import { applyImport } from '@/modules/openapi'
export const POST = route(async ({ req, user }) => applyImport(user, await req.json()))

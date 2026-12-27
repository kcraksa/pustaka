import { route } from '@/lib/http'
import { previewKamus } from '@/modules/kamus-import'
export const POST = route(async ({ req, user }) => previewKamus(user, await req.json()))

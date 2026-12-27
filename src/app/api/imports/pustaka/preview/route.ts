import { route } from '@/lib/http'
import { previewPustaka } from '@/modules/pustaka-import'
export const POST = route(async ({ req, user }) => previewPustaka(user, await req.json()))

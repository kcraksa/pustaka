import { notFound } from '@/lib/errors'
import { route } from '@/lib/http'
import { create, list } from '@/modules/crud'
import { isKind } from '@/modules/kinds'

const kindOf = (k: string) => { if (!isKind(k)) throw notFound('Unknown type.'); return k }
export const GET = route(({ params, q }) => list(kindOf(params.kind), q))
export const POST = route(async ({ req, user, params }) => Response.json(await create(user, kindOf(params.kind), await req.json()), { status: 201 }))

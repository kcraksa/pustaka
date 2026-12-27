import { db } from '@/lib/db'
import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { find, patch } from '@/modules/crud'
import { isKind } from '@/modules/kinds'

const target = (p: Record<string, string>) => {
  const id = intParam(p.id)
  if (!isKind(p.kind) || !id) throw notFound()
  return [p.kind, id] as const
}
export const GET = route(({ params }) => find(db, ...target(params)))
export const PATCH = route(async ({ req, user, params }) => patch(user, ...target(params), await req.json()))

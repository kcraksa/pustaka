import { db } from '@/lib/db'
import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { saveTraceSteps, traceSteps } from '@/modules/trace-steps'

const owner = (raw: string) => {
  const id = intParam(raw)
  if (!id) throw notFound()
  return { kind: 'event-consumers' as const, id }
}
export const GET = route(({ params }) => traceSteps(db, owner(params.id)))
export const PUT = route(async ({ req, user, params }) => saveTraceSteps(user, owner(params.id), await req.json()))

import { Prisma } from '@prisma/client'
import { ZodError } from 'zod'
import type { CurrentUser } from './access'
import { AppError } from './errors'
import { currentUser } from './session'

type Ctx = { params: Promise<Record<string, string>> }
type Args = { req: Request; user: CurrentUser; params: Record<string, string>; q: URLSearchParams }

export function errorResponse(e: unknown): Response {
  const send = (status: number, code: string, message: string, details?: unknown) => Response.json({ code, message, details }, { status })
  if (e instanceof AppError) return send(e.status, e.code, e.message, e.details)
  if (e instanceof ZodError) {
    const first = e.issues[0]
    return send(400, 'INVALID', first ? `${first.path.join('.') || 'Input'}: ${first.message}` : 'Invalid input.', e.issues)
  }
  if (e instanceof SyntaxError) return send(400, 'INVALID', 'The data could not be read.')
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2002') return send(409, 'DUPLICATE', 'This already exists.')
    if (e.code === 'P2003') return send(409, 'IN_USE', 'Still in use, or it points to something missing.')
    if (e.code === 'P2025') return send(404, 'NOT_FOUND', 'Not found.')
    if (e.code === 'P2034') return send(409, 'STALE_VERSION', 'Someone else is editing this. Try again.')
  }
  console.error(e)
  return send(500, 'INTERNAL', 'Something went wrong on the server.')
}

/** Satu pintu untuk semua API: wajib login, error satu bentuk. */
export const route = (fn: (a: Args) => Promise<unknown>) => async (req: Request, ctx: Ctx) => {
  try {
    if (req.method !== 'GET' && req.headers.get('sec-fetch-site') === 'cross-site') throw new AppError(403, 'FORBIDDEN', 'Requests from other sites are not allowed.')
    const user = await currentUser()
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Your session ended. Sign in again.')
    const out = await fn({ req, user, params: await ctx.params, q: new URL(req.url).searchParams })
    return out instanceof Response ? out : Response.json(out ?? { ok: true })
  } catch (e) {
    return errorResponse(e)
  }
}

export const intParam = (v: string | null | undefined) => {
  const n = Number(v)
  return Number.isInteger(n) && n > 0 ? n : undefined
}

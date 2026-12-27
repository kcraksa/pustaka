export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message)
  }
}
export const badRequest = (m: string, d?: unknown) => new AppError(400, 'INVALID', m, d)
export const forbidden = (m = 'You are not allowed to change this.') => new AppError(403, 'FORBIDDEN', m)
export const notFound = (m = 'Not found.') => new AppError(404, 'NOT_FOUND', m)
export const conflict = (code: 'DUPLICATE' | 'STALE_VERSION' | 'IN_USE' | 'ARCHIVED', m: string, d?: unknown) =>
  new AppError(409, code, m, d)
export const staleVersion = () =>
  conflict('STALE_VERSION', 'Someone else changed this after you opened it. Reload, then redo your change.')
export const tooLarge = (m = 'The file is larger than 5 MB.') => new AppError(413, 'TOO_LARGE', m)

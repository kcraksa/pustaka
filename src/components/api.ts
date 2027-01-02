import type { Kind } from '@/modules/kinds'

export class ApiError extends Error {
  constructor(message: string, public code: string, public details?: any) { super(message) }
}

export async function send<T = any>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData
  const res = await fetch(url, { method, body: body === undefined ? undefined : form ? body : JSON.stringify(body), headers: body === undefined || form ? undefined : { 'Content-Type': 'application/json' } })
    .catch(() => { throw new ApiError('Can’t reach the server. Check your network or VPN, then try again.', 'NETWORK') })
  const out = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(out?.message ?? 'Something went wrong on the server.', out?.code ?? 'INTERNAL', out?.details)
  return out
}

export type Option = { id: number; display: string; [k: string]: any }
const cache = new Map<string, Promise<Option[]>>()
/** Daftar pilihan disimpan sampai ada data baru yang dibuat dari halaman ini. */
export function options(kind: Kind, filter = ''): Promise<Option[]> {
  const url = `/api/${kind}?${filter}`
  let hit = cache.get(url)
  if (!hit) {
    hit = send<Option[]>('GET', url)
    hit.catch(() => cache.delete(url))
    cache.set(url, hit)
  }
  return hit
}
export const forget = () => cache.clear()

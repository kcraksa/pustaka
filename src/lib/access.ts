import type { Team } from '@prisma/client'
import { forbidden } from './errors'

export type CurrentUser = { id: number; name: string; email: string; team: Team; isAdmin: boolean; editorAppIds: number[] }

export const canEditApp = (u: CurrentUser, appId: number) => u.isAdmin || u.editorAppIds.includes(appId)
/** Service, API, tabel, dan event dipakai bersama: editor aplikasi mana pun boleh mengubahnya. */
export const canEditShared = (u: CurrentUser) => u.isAdmin || u.editorAppIds.length > 0
export const canCheck = (u: CurrentUser, appId: number, side: 'FE' | 'BE') =>
  u.isAdmin || (canEditApp(u, appId) && u.team === (side === 'FE' ? 'frontend' : 'backend'))

export function assertCan(ok: boolean, message?: string): asserts ok {
  if (!ok) throw forbidden(message)
}

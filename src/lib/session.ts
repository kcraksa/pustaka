import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import type { CurrentUser } from './access'
import { db } from './db'

/** Hak akses selalu dibaca dari database, jadi pencabutan berlaku di request berikutnya. */
export const currentUser = cache(async (): Promise<CurrentUser | null> => {
  const uid = ((await auth()) as { uid?: number } | null)?.uid
  if (!uid) return null
  const u = await db.user.findUnique({ where: { id: uid }, include: { editorOf: true } })
  return u && { id: u.id, name: u.name, email: u.email, team: u.team, isAdmin: u.isAdmin, editorAppIds: u.editorOf.map((e) => e.appId) }
})

export async function pageUser() {
  return (await currentUser()) ?? redirect('/login')
}

/** Aplikasi yang terakhir dipilih di bar atas; undefined = semua aplikasi. */
export async function selectedApp() {
  return Number((await cookies()).get('app')?.value) || undefined
}

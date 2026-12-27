import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import MicrosoftEntraID from 'next-auth/providers/microsoft-entra-id'
import { db } from '@/lib/db'

/** Hanya hidup di `next dev`. Build production selalu NODE_ENV=production. */
export const devLogin = process.env.NODE_ENV !== 'production' && process.env.DEV_LOGIN === '1'
const tenant = process.env.ENTRA_TENANT_ID
const EIGHT_HOURS = 8 * 60 * 60

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: 'jwt', maxAge: EIGHT_HOURS },
  pages: { signIn: '/login', error: '/login' },
  providers: [
    ...(tenant
      ? [
          MicrosoftEntraID({
            clientId: process.env.ENTRA_CLIENT_ID,
            clientSecret: process.env.ENTRA_CLIENT_SECRET,
            issuer: `https://login.microsoftonline.com/${tenant}/v2.0`,
            // profil bawaan mengambil foto dari Microsoft Graph; tidak dibutuhkan
            profile: (p) => ({ id: p.oid, name: p.name, email: p.email ?? p.preferred_username }),
          }),
        ]
      : []),
    ...(devLogin
      ? [
          Credentials({
            credentials: { userId: {} },
            authorize: async ({ userId }) => {
              const u = await db.user.findUnique({ where: { id: Number(userId) || 0 } })
              return u && { id: String(u.id), name: u.name, email: u.email }
            },
          }),
        ]
      : []),
  ],
  callbacks: {
    signIn: ({ account, profile }) =>
      account?.provider === 'credentials' ? devLogin : !!tenant && profile?.tid === tenant && !!profile?.oid,
    async jwt({ token, account, profile, user }) {
      if (account) {
        token.loginAt = Date.now()
        if (account.provider === 'credentials') token.uid = Number(user.id)
        else {
          const objectId = String(profile!.oid)
          const seen = {
            name: String(profile!.name ?? 'No name').slice(0, 200),
            email: String(profile!.email ?? profile!.preferred_username ?? '').slice(0, 255),
          }
          const isAdmin = (process.env.ADMIN_OIDS ?? '').split(',').map((s) => s.trim()).includes(objectId)
          const row = await db.user.upsert({
            where: { tenantId_objectId: { tenantId: tenant!, objectId } },
            create: { tenantId: tenant!, objectId, ...seen, isAdmin },
            update: { ...seen, ...(isAdmin && { isAdmin }) },
          })
          token.uid = row.id
        }
      }
      // Batas keras 8 jam sejak login; maxAge saja akan diperpanjang setiap kali dipakai.
      if (Date.now() - Number(token.loginAt ?? 0) > EIGHT_HOURS * 1000) return null
      return token
    },
    session({ session, token }) {
      ;(session as { uid?: number }).uid = token.uid as number
      return session
    },
  },
})

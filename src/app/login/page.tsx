import { AuthError } from 'next-auth'
import { redirect } from 'next/navigation'
import { devLogin, signIn } from '@/auth'
import { Brand } from '@/components/nav'
import { db } from '@/lib/db'
import { currentUser } from '@/lib/session'

export const metadata = { title: 'Sign in' }
export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUser()) redirect('/')
  const { error } = await searchParams
  const users = devLogin ? await db.user.findMany({ orderBy: { id: 'asc' } }) : []
  console.log(users);
  const go = async (provider: string, data: Record<string, string>) => {
    'use server'
    try {
      await signIn(provider, { ...data, redirectTo: '/' })
    } catch (e) {
      if (e instanceof AuthError) redirect(`/login?error=${e.type}`)
      throw e
    }
  }
  const microsoft = async () => { 'use server'; await go('microsoft-entra-id', {}) }
  const dev = async (f: FormData) => { 'use server'; await go('credentials', { userId: String(f.get('userId')) }) }
  return (
    <div className="login card stack">
      <Brand />
      <h1>Sign in</h1>

      {error && <p className="msg bad" role="alert">{error === 'Configuration' ? 'Sign-in is not set up yet.' : 'This account has no access. Use your work Microsoft account.'} For access, contact {process.env.ACCESS_CONTACT || 'the Pustaka admin'}.</p>}
      {process.env.ENTRA_TENANT_ID ? <form action={microsoft}><button className="primary">Sign in with Microsoft</button></form> : !devLogin && <p className="msg">Microsoft sign-in is not set up on this server.</p>}
      {devLogin && <form action={dev} className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: '1rem' }}>
        <label className="f"><span>Local sign-in (development only)</span><select name="userId">{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        {users.length ? <button className="primary">Sign in as this user</button> : <p className="msg">No users yet. Run <code>pnpm db:seed</code>.</p>}
      </form>}
    </div>
  )
}

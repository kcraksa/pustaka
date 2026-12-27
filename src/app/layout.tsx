import { GeistMono } from 'geist/font/mono'
import { GeistSans } from 'geist/font/sans'
import { LogOut, Search } from 'lucide-react'
import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { signOut } from '@/auth'
import { SideNav } from '@/components/nav'
import { canEditShared } from '@/lib/access'
import { db } from '@/lib/db'
import { currentUser } from '@/lib/session'
import './globals.css'

export const metadata: Metadata = { title: { default: 'Kamus Engineer', template: '%s · Kamus Engineer' }, description: 'How every page, API, rule, and piece of data works.' }

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  const apps = user ? await db.app.findMany({ where: { status: 'active' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }) : []
  const app = (await cookies()).get('app')?.value ?? ''
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        {user ? (
          <div className="shell">
            <SideNav admin={user.isAdmin} editor={canEditShared(user)} apps={apps} app={app} />
            <div style={{ minWidth: 0 }}>
              <header className="topbar">
                <span className="burger" style={{ width: 24 }} />
                <form action="/search" className="find" role="search"><Search size={16} />
                  <input name="q" type="search" aria-label="Search pages, APIs, tables, rules" placeholder="Search a button, page, or API" maxLength={500} />
                </form>
                <div className="who small"><span>{user.name}</span>
                  <form action={async () => { 'use server'; await signOut({ redirectTo: '/login' }) }}><button className="icon" aria-label="Sign out" title="Sign out"><LogOut size={18} /></button></form>
                </div>
              </header>
              <main>{children}</main>
            </div>
          </div>
        ) : <main>{children}</main>}
      </body>
    </html>
  )
}

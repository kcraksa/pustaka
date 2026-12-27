import { AppWindow } from 'lucide-react'
import Link from 'next/link'
import { Empty } from '@/components/bits'
import { EntityButton } from '@/components/form'
import { db } from '@/lib/db'
import { pageUser } from '@/lib/session'

export const metadata = { title: 'Apps' }
export default async function Page() {
  const user = await pageUser()
  const active = { where: { status: 'active' as const } }
  const apps = await db.app.findMany({ ...active, include: { roles: { ...active, select: { name: true }, orderBy: { id: 'asc' } }, _count: { select: { screens: active, flows: active, modules: active } } }, orderBy: { name: 'asc' } })
  const add = user.isAdmin && <EntityButton kind="apps" label="New app" goTo="/apps/:id" primary />
  return <>
    <div className="head"><h1>Apps</h1>{apps.length > 0 && <div className="row">{add}</div>}</div>
    {apps.length ? <div className="grid">{apps.map((a) => <Link key={a.id} href={`/apps/${a.id}`} className="card ask"><AppWindow size={20} strokeWidth={1.8} /><strong>{a.name}</strong><span>{a._count.flows} {a._count.flows === 1 ? 'flow' : 'flows'}, {a._count.screens} {a._count.screens === 1 ? 'page' : 'pages'}</span></Link>)}</div>
      : <div className="card"><Empty icon={AppWindow} title="No apps yet" action={add}>{!user.isAdmin && 'Ask an admin to add one.'}</Empty></div>}
  </>
}

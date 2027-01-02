'use client'
import { AppWindow, ChevronDown, CircleHelp, Database, House, Map, Menu, Monitor, Plug, Plus, Radar, Route, Scale, UsersRound } from 'lucide-react'
import Form from 'next/form'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'

const MAIN = [['/', 'Home', House], ['/flows', 'Flows', Route], ['/screens', 'Pages', Monitor], ['/endpoints', 'APIs', Plug]] as const
const MORE = [['/impact', 'Impact check', Radar], ['/rules', 'Rules', Scale], ['/map', 'System map', Map], ['/reference', 'Services & data', Database], ['/apps', 'Apps', AppWindow], ['/admin', 'Users & archive', UsersRound], ['/guide', 'Help', CircleHelp]] as const

export function Brand() {
  return <Link href="/" className="brand"><img src="/icon.svg" alt="" width={26} height={26} />Pustaka</Link>
}

export function SideNav({ admin, editor, apps, app }: { admin: boolean; editor: boolean; apps: { id: number; name: string }[]; app: string }) {
  const path = usePathname()
  const [openAt, setOpenAt] = useState<string>() // menu HP tertutup sendiri begitu halamannya berganti
  const open = openAt === path
  const at = (href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`))
  const link = ([href, label, Icon]: (typeof MAIN | typeof MORE)[number]) => <Link key={href} href={href} aria-current={at(href) ? 'page' : undefined}><Icon size={17} strokeWidth={1.8} />{label}</Link>
  return (
    <>
      <button type="button" className="icon burger" style={{ position: 'fixed', top: 12, left: 10, zIndex: 16 }} aria-label="Open menu" aria-expanded={open} onClick={() => setOpenAt(path)}><Menu size={20} /></button>
      {open && <button type="button" className="scrim" aria-label="Close menu" onClick={() => setOpenAt(undefined)} />}
      <aside className={`side-nav${open ? ' open' : ''}`}>
        <Brand />
        {editor && <><Link className="btn primary" href="/recordings"><Route size={16} />Record a flow</Link><Link className="btn" href="/isi"><Plus size={16} />Add page</Link></>}
        {apps.length > 1 && <AppSwitch apps={apps} value={app} />}
        <nav aria-label="Main">
          <div>{MAIN.map(link)}</div>
          <details open={MORE.some(([href]) => at(href)) || undefined}><summary>More<ChevronDown size={15} /></summary><div>{MORE.filter(([href]) => href !== '/admin' || admin).map(link)}</div></details>
        </nav>
      </aside>
    </>
  )
}

/** Pilihan terakhir diingat setahun. */
function AppSwitch({ apps, value }: { apps: { id: number; name: string }[]; value: string }) {
  const router = useRouter()
  return (
    <label className="scope"><span>App</span>
      <select defaultValue={apps.some((a) => String(a.id) === value) ? value : ''} onChange={(e) => {
        document.cookie = `app=${e.target.value}; path=/; max-age=31536000; samesite=lax`
        router.refresh()
      }}>
        <option value="">All apps</option>
        {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </label>
  )
}

/** Penyaring langsung jalan begitu pilihannya diganti. */
export function Filters({ children }: { children: React.ReactNode }) {
  return <Form action={usePathname()} className="filters" onChange={(e) => (e.currentTarget as HTMLFormElement).requestSubmit()}>{children}</Form>
}
export function Filter({ name, label, value, all = 'All', options }: { name: string; label: string; value?: string; all?: string; options: (readonly [string | number, string])[] }) {
  return <label><span>{label}</span><select name={name} defaultValue={value ?? ''}><option value="">{all}</option>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
}
export function Tabs({ label, items }: { label: string; items: { href: string; label: string; on: boolean }[] }) {
  return <nav className="tabs" aria-label={label}>{items.map((t) => <Link key={t.href} href={t.href} aria-current={t.on ? 'page' : undefined}>{t.label}</Link>)}</nav>
}

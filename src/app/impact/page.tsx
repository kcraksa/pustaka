import Link from 'next/link'
import { fmt } from '@/components/bits'
import { ImpactForm } from '@/components/impact-view'
import { db } from '@/lib/db'
import { pageUser } from '@/lib/session'
import { IMPACT_ENTITIES, type ImpactEntity } from '@/modules/kinds'

export const metadata = { title: 'Impact check' }
export default async function Page({ searchParams }: { searchParams: Promise<{ entity?: string; id?: string }> }) {
  await pageUser()
  const { entity, id } = await searchParams
  const saved = await db.analysis.findMany({ select: { id: true, title: true, createdAt: true, user: { select: { name: true } } }, orderBy: { id: 'desc' }, take: 30 })
  const initial = entity && Object.hasOwn(IMPACT_ENTITIES, entity) && Number(id) ? [{ entity: entity as ImpactEntity, entityId: Number(id), changeType: 'Change content', note: '' }] : []
  return <>
    <div className="head"><div><h1>Impact check</h1><p className="quiet">See what a change affects before you make it.</p></div></div>
    <ImpactForm key={`${entity}-${id}`} initial={initial} />
    <section className="card"><h2>Saved checks</h2>{saved.length ? <ul className="plain">{saved.map((a) => <li key={a.id}><Link href={`/impact/${a.id}`}>{a.title}</Link> <span className="quiet small">{a.user.name}, {fmt(a.createdAt)}</span></li>)}</ul> : <p className="quiet" style={{ margin: 0 }}>None yet.</p>}</section>
  </>
}

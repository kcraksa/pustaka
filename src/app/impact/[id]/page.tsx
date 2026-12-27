import { notFound } from 'next/navigation'
import { Crumb, fmtTime } from '@/components/bits'
import { SavedImpact } from '@/components/impact-view'
import { Menu } from '@/components/ui'
import { db } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { pageUser } from '@/lib/session'
import { loadGraph } from '@/modules/graph'
import { computeImpact, diffImpact, openAnalysis } from '@/modules/impact'
import type { ImpactItem } from '@/modules/kinds'

export const metadata = { title: 'Impact check' }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await pageUser()
  const a = await openAnalysis(db, Number((await params).id) || 0).catch((e) => { if (e instanceof AppError) notFound(); throw e })
  let stale = true // yang diubah sudah diarsipkan juga berarti datanya berubah
  try {
    const d = diffImpact(a.result, computeImpact(await loadGraph(db), a.items as unknown as ImpactItem[]))
    stale = d.added.length + d.removed.length + d.changed.length > 0
  } catch (e) { if (!(e instanceof AppError)) throw e }
  return <>
    <div className="head"><div><Crumb href="/impact">Impact check</Crumb><h1>{a.title}</h1><p className="quiet small">Saved by {a.user.name}, {fmtTime(a.createdAt)} WIB</p>{a.note && <p style={{ whiteSpace: 'pre-wrap' }}>{a.note}</p>}</div><Menu label="Export"><a href={`/api/export/analyses/${a.id}?format=md`}>Markdown</a><a href={`/api/export/analyses/${a.id}?format=csv`}>CSV</a></Menu></div>
    <section className="card"><h2>What changes</h2><ul className="plain">{a.result.changes.map((c, i) => <li key={i}><strong>{c.label}</strong> <span className="tag">{c.changeType}</span>{c.note && <> {c.note}</>}</li>)}</ul></section>
    <SavedImpact id={a.id} result={a.result} stale={stale} />
  </>
}

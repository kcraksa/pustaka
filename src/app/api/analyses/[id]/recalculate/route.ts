import { db } from '@/lib/db'
import { AppError, notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { loadGraph } from '@/modules/graph'
import { computeImpact, diffImpact, openAnalysis } from '@/modules/impact'
import type { ImpactItem } from '@/modules/kinds'

/** Menghitung ulang tanpa menyimpan; hasil lama tetap ada. */
export const POST = route(async ({ params }) => {
  const id = intParam(params.id)
  if (!id) throw notFound()
  const a = await openAnalysis(db, id)
  const g = await loadGraph(db)
  const gone: string[] = []
  const items = (a.items as unknown as ImpactItem[]).filter((item, i) => {
    try {
      computeImpact(g, [item])
      return true
    } catch (e) {
      if (!(e instanceof AppError)) throw e
      gone.push(a.result.changes[i]?.label ?? item.entity)
      return false
    }
  })
  const result = computeImpact(g, items)
  return { result, gone, diff: diffImpact(a.result, result) }
})

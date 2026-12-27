import { notFound } from '@/lib/errors'
import { intParam, route } from '@/lib/http'
import { exportAnalysis, exportFlow, exportSearch } from '@/modules/export'

/** jenis: flows, analyses, atau search (id bebas, kata cari di ?q=). */
export const GET = route(async ({ params, q }) => {
  const format = q.get('format') === 'csv' ? 'csv' : 'md'
  const id = intParam(params.id)
  let body: string
  if (params.kind === 'flows' && id) body = await exportFlow(id, format)
  else if (params.kind === 'analyses' && id) body = await exportAnalysis(id, format)
  else if (params.kind === 'search') body = await exportSearch(q.get('q') ?? '', format, { app: intParam(q.get('app')), screen: intParam(q.get('screen')), type: q.get('type') || undefined, service: q.get('service') || undefined, method: q.get('method') || undefined, role: q.get('role') || undefined })
  else throw notFound()
  return new Response(body, { headers: { 'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'text/markdown; charset=utf-8', 'Content-Disposition': `attachment; filename="pustaka-${params.kind}-${id ?? 'results'}.${format}"` } })
})

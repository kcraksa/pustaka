import { route, intParam } from '@/lib/http'
import { searchWords } from '@/modules/search'
export const GET = route(async ({ q }) => {
  const text = (q.get('q') ?? '').trim().slice(0, 500)
  return text ? searchWords(text, q.get('type') || undefined, intParam(q.get('app'))) : { hits: [], elsewhere: 0 }
})

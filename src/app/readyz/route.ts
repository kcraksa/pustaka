import { db } from '@/lib/db'
export const dynamic = 'force-dynamic'
export const GET = () => db.$queryRaw`SELECT 1`.then(() => new Response('ok'), () => new Response('database unreachable', { status: 503 }))

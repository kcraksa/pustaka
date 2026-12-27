import { notFound, redirect } from 'next/navigation'
import { Crumb } from '@/components/bits'
import { FlowEditor } from '@/components/flow-editor'
import { canEditApp } from '@/lib/access'
import { db } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { pageUser } from '@/lib/session'
import { flowDraft } from '@/modules/flow-draft'
import { flowDetail } from '@/modules/flows'

export const metadata = { title: 'Edit flow' }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await pageUser()
  const f = await flowDetail(Number((await params).id) || 0).catch((e) => { if (e instanceof AppError) notFound(); throw e })
  if (!canEditApp(user, f.appId) || f.status === 'archived') redirect(`/flows/${f.id}`)
  const roles = await db.appRole.findMany({ where: { appId: f.appId, status: 'active' }, select: { id: true, name: true }, orderBy: { id: 'asc' } })
  return <>
    <div className="head"><div><Crumb href={`/flows/${f.id}`}>{f.name}</Crumb><h1>Edit flow</h1></div></div>
    <FlowEditor roles={roles} draft={flowDraft(f)} />
  </>
}

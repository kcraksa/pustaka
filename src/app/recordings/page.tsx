import Link from 'next/link'
import { RecordingReview } from '@/components/recording-review'
import { canEditApp } from '@/lib/access'
import { db } from '@/lib/db'
import { pageUser, selectedApp } from '@/lib/session'

export const metadata = {title:'Record a flow'}
export default async function Page() {
  const user=await pageUser()
  const apps=(await db.app.findMany({where:{status:'active'},select:{id:true,name:true,baseUrl:true},orderBy:{name:'asc'}})).filter(a=>canEditApp(user,a.id))
  return <><div className="head"><div><h1>Record a flow</h1><p className="quiet">Record in Chrome, review the timeline, then import a draft.</p></div><Link className="btn" href="/isi">Manual entry</Link></div>{apps.length?<RecordingReview apps={apps} initialApp={await selectedApp()}/>:<p className="msg">Ask an admin to grant editor access to an app first.</p>}</>
}

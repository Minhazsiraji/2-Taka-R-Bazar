import Link from 'next/link'
import { AdminShell } from '@/components/admin-shell'
import { requireSuperAdmin } from '@/lib/auth'
export const dynamic='force-dynamic'
export const metadata={title:'2TBR CRM | Inbox',robots:{index:false,follow:false}}
export default async function CRMInbox(){
 const {supabase:db}=await requireSuperAdmin()
 const result=await db.from('crm_conversations').select('id,state,created_at,crm_identities(channel,crm_contacts(display_name))').order('created_at',{ascending:false}).limit(100)
 return <AdminShell><div className="grid gap-5">
  <header className="card"><p className="card-title">2TBR · CRM inbox foundation</p><h1 className="text-3xl font-black">Unified inbox</h1><p className="muted mt-2">Read-only conversation directory. No live channel connections or outbound sending are enabled in this release.</p><div className="mt-3 flex flex-wrap gap-2"><Link href="/admin/crm" className="btn-secondary">Sales overview</Link><Link href="/admin/crm/leads" className="btn-secondary">Lead management</Link></div></header>
  <section className="grid gap-2 sm:grid-cols-3">{['Facebook Messenger','WhatsApp','Website / app'].map(name=><div key={name} className="admin-ops-stat"><strong>{name}</strong><p className="muted text-sm">Integration not verified</p></div>)}</section>
  <section className="card"><h2 className="section-title">Conversations</h2>
  {result.error?<p className="error" role="alert">Conversation storage is unavailable. Channel reception has not been enabled.</p>:!result.data?.length?<p className="muted mt-3">No conversations stored.</p>:<div className="mt-3 grid gap-2">{result.data.map(c=>{
   const identity=(Array.isArray(c.crm_identities)?c.crm_identities[0]:c.crm_identities) as unknown as {channel?:string;crm_contacts?:{display_name?:string}|{display_name?:string}[]}|null
   const contact=Array.isArray(identity?.crm_contacts)?identity.crm_contacts[0]:identity?.crm_contacts
   return <div className="admin-ops-stat" key={c.id}><strong>{contact?.display_name??'Unknown contact'}</strong><p className="muted text-sm">{identity?.channel??'Unknown channel'} · {c.state}</p></div>
  })}</div>}
  </section>
 </div></AdminShell>
}

import Link from 'next/link'
import {AdminShell} from '@/components/admin-shell'
import {requireSuperAdmin} from '@/lib/auth'
export const dynamic='force-dynamic'
export const metadata={title:'2TBR CRM | Inbox',robots:{index:false,follow:false}}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Identity={channel?:string;contact_id?:string;crm_contacts?:{display_name?:string}|{display_name?:string}[]}
export default async function Inbox({searchParams}:{searchParams:Promise<{conversation?:string}>}){
 const {supabase:db}=await requireSuperAdmin(),sp=await searchParams
 const result=await db.from('crm_conversations').select('id,state,created_at,crm_identities(channel,contact_id,crm_contacts(display_name))').order('created_at',{ascending:false}).limit(100)
 const chosen=uuid.test(sp.conversation??'')?result.data?.find(c=>c.id===sp.conversation):undefined
 const identity=(c:typeof chosen)=>{const a=c?.crm_identities;return (Array.isArray(a)?a[0]:a) as unknown as Identity|null}
 const selected=identity(chosen)
 const [messages,leads]=await Promise.all([
 chosen?db.from('crm_messages').select('id,body,direction,occurred_at').eq('conversation_id',chosen.id).order('occurred_at',{ascending:false}).limit(100):Promise.resolve({data:[],error:null}),
 selected?.contact_id?db.from('crm_leads').select('id,source,stage,interest').eq('contact_id',selected.contact_id).order('created_at',{ascending:false}).limit(20):Promise.resolve({data:[],error:null})
 ])
 return <AdminShell><div className="grid gap-5">
 <header className="card"><p className="card-title">2TBR · Customer conversations</p><h1 className="text-3xl font-black">Unified inbox</h1><p className="muted mt-2">Incoming text messages from authorized Meta business assets appear here after webhook configuration. No automatic outbound replies or order creation. An enquiry is not a confirmed order.</p><div className="mt-3 flex flex-wrap gap-2"><Link className="btn-primary" href="/orders">Create manual order</Link><Link className="btn-secondary" href="/leads">Lead pipeline</Link></div></header>
 <section className="card"><h2 className="section-title">Conversations</h2><p className="muted">Latest 100 conversations. Live channel connection must be verified separately; an empty inbox is not proof of connection.</p>
 {result.error?<p role="alert" className="error">Conversation storage unavailable.</p>:!result.data?.length?<p className="muted mt-3">No messages received yet.</p>:<div className="grid gap-2 mt-3">{result.data.map(c=>{const i=identity(c),person=Array.isArray(i?.crm_contacts)?i.crm_contacts[0]:i?.crm_contacts;return <Link key={c.id} href={'/inbox?conversation='+c.id} className="admin-ops-stat"><strong>{person?.display_name??'Unknown contact'}</strong><p className="muted">{i?.channel??'Unknown channel'} · {c.state} · {c.id.slice(0,8)}</p></Link>})}</div>}
 </section>
 {chosen&&<section className="card"><h2 className="section-title">Message history · {selected?.channel}</h2>
 {messages.error?<p role="alert" className="error">Messages unavailable.</p>:<div className="grid gap-2 mt-3">{[...(messages.data??[])].reverse().map(m=><article key={m.id} className="admin-ops-stat"><p className="muted text-sm">{m.direction} · {new Date(m.occurred_at).toLocaleString('en-BD',{timeZone:'Asia/Dhaka'})}</p><p className="whitespace-pre-wrap break-words">{m.body??''}</p></article>)}</div>}
 <h3 className="font-bold mt-4">Related enquiries</h3>{leads.error?<p role="alert" className="error">Leads unavailable.</p>:<div className="grid gap-2 mt-2">{(leads.data??[]).map(l=><article key={l.id} className="admin-ops-stat"><p className="whitespace-pre-wrap break-words">{l.interest}</p><p className="muted">{l.stage}</p>{l.stage!=='lost'&&<Link className="btn-secondary mt-2" href={'/orders?lead='+l.id}>Confirm retail order from enquiry</Link>}</article>)}</div>}
 </section>}
 </div></AdminShell>
}

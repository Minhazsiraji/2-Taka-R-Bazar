import Link from 'next/link'
import {randomUUID} from 'node:crypto'
import {redirect} from 'next/navigation'
import {revalidatePath} from 'next/cache'
import {AdminShell} from '@/components/admin-shell'
import {requireSuperAdmin} from '@/lib/auth'
export const dynamic='force-dynamic'
export const metadata={title:'2TBR CRM | Inbox',robots:{index:false,follow:false}}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Person={display_name?:string;supplied_phone?:string}
type Identity={channel?:string;contact_id?:string;crm_contacts?:Person|Person[]}
async function sendReply(f:FormData){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 const conversation=String(f.get('conversation')??''),id=String(f.get('id')??''),body=String(f.get('body')??'').trim()
 if(!uuid.test(conversation)||!uuid.test(id)||!body||body.length>1000||f.get('confirmed')!=='on')redirect('/inbox?reply=invalid')
 const result=await db.functions.invoke('crm-meta-reply',{body:{action:'reply',id,conversation,text:body,confirmed:true}})
 const states=['accepted','rejected','uncertain','disabled','not_configured','window_or_access','duplicate_or_pending','unsupported_recipient','unavailable']
 const state=!result.error&&states.includes(result.data?.status)?result.data.status:'uncertain'
 revalidatePath('/inbox');redirect('/inbox?conversation='+conversation+'&reply='+state)
}
async function updateContact(f:FormData){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 const conversation=String(f.get('conversation')??''),name=String(f.get('name')??'').trim(),phone=String(f.get('phone')??'').trim()
 if(!uuid.test(conversation)||name.length<1||name.length>120||(phone&&!/^01[3-9][0-9]{8}$/.test(phone)))redirect('/inbox?reply=invalid')
 const r=await db.rpc('crm_update_conversation_contact',{p_conversation:conversation,p_name:name,p_phone:phone?'+88'+phone:null})
 revalidatePath('/inbox');revalidatePath('/leads');redirect('/inbox?conversation='+conversation+'&reply='+(r.error?'contact_failed':'contact_saved'))
}
export default async function Inbox({searchParams}:{searchParams:Promise<{conversation?:string;reply?:string}>}){
 const {supabase:db}=await requireSuperAdmin(),sp=await searchParams
 const result=await db.from('crm_conversations').select('id,state,created_at,crm_identities(channel,contact_id,crm_contacts(display_name,supplied_phone))').order('created_at',{ascending:false}).limit(100)
 const chosen=uuid.test(sp.conversation??'')?result.data?.find(c=>c.id===sp.conversation):undefined
 const identity=(c:typeof chosen)=>{const a=c?.crm_identities;return (Array.isArray(a)?a[0]:a) as unknown as Identity|null}
 const selected=identity(chosen)
 const [messages,leads,replyStatus,outbound]=await Promise.all([
 chosen?db.from('crm_messages').select('id,body,direction,occurred_at,is_test').eq('conversation_id',chosen.id).order('occurred_at',{ascending:false}).limit(100):Promise.resolve({data:[],error:null}),
 selected?.contact_id?db.from('crm_leads').select('id,source,stage,interest,is_test').eq('contact_id',selected.contact_id).eq('is_test',false).order('created_at',{ascending:false}).limit(20):Promise.resolve({data:[],error:null}),
 db.functions.invoke('crm-meta-reply',{body:{action:'status'}}),
 chosen?db.from('crm_outbound_requests').select('id,state,created_at').eq('conversation_id',chosen.id).order('created_at',{ascending:false}).limit(10):Promise.resolve({data:[],error:null})
 ])
 const person=Array.isArray(selected?.crm_contacts)?selected.crm_contacts[0]:selected?.crm_contacts
 const enabled=replyStatus.data?.enabled===true&&!replyStatus.error
 const channelReady=selected?.channel==='whatsapp'?replyStatus.data?.configured?.whatsapp===true:replyStatus.data?.configured?.messenger===true
 const latestInbound=(messages.data??[]).find(m=>m.direction==='inbound')
 const within=latestInbound&&Date.now()-new Date(latestInbound.occurred_at).getTime()>=0&&Date.now()-new Date(latestInbound.occurred_at).getTime()<86100000
 const pending=(outbound.data??[]).some(o=>o.state==='sending'||o.state==='uncertain')
 const notices:Record<string,string>={accepted:'Meta accepted the reply; delivery is not yet confirmed.',rejected:'Meta rejected the reply. Check provider access before retrying.',uncertain:'Delivery result uncertain. Do not resend until reconciled.',disabled:'API replies are not enabled.',not_configured:'This channel or number is not configured for replies.',window_or_access:'Reply window expired or access denied.',duplicate_or_pending:'Duplicate or unresolved send blocked.',unsupported_recipient:'Recipient requires additional provider identity support.',unavailable:'Reply service unavailable.',invalid:'Check required details.',contact_saved:'Contact saved.',contact_failed:'Contact update failed.'}
 return <AdminShell><div className="grid gap-5">
 <header className="card"><p className="card-title">2TBR · Customer conversations</p><h1 className="text-3xl font-black">Unified inbox</h1><p className="muted mt-2">Incoming text messages from authorized Meta business assets appear here after webhook configuration. Owner-initiated replies require a connected sending account and an open service window. No automatic outbound replies or order creation. An enquiry is not a confirmed order.</p><div className="mt-3 flex flex-wrap gap-2"><Link className="btn-primary" href="/orders">Create manual order</Link><Link className="btn-secondary" href="/leads">Lead pipeline</Link></div></header>
 {sp.reply&&notices[sp.reply]&&<p role="status" className="notice">{notices[sp.reply]}</p>}
 <section className="card"><h2 className="section-title">Conversations</h2><p className="muted">Latest 100 conversations. Live channel connection must be verified separately; an empty inbox is not proof of connection.</p>
 {result.error?<p role="alert" className="error">Conversation storage unavailable.</p>:!result.data?.length?<p className="muted mt-3">No messages received yet.</p>:<div className="grid gap-2 mt-3">{result.data.map(c=>{const i=identity(c),person=Array.isArray(i?.crm_contacts)?i.crm_contacts[0]:i?.crm_contacts;return <Link key={c.id} href={'/inbox?conversation='+c.id} className="admin-ops-stat"><strong>{person?.display_name??'Unknown contact'}</strong><p className="muted">{i?.channel??'Unknown channel'} · {person?.supplied_phone??'Phone not shared'} · {c.state} · {c.id.slice(0,8)}</p></Link>})}</div>}
 </section>
 {chosen&&<section className="card"><h2 className="section-title">Message history · {selected?.channel}</h2>
 {messages.error?<p role="alert" className="error">Messages unavailable.</p>:<div className="grid gap-2 mt-3">{[...(messages.data??[])].reverse().map(m=><article key={m.id} className="admin-ops-stat"><p className="muted text-sm">{m.is_test?'TEST · ':''}{m.direction} · {new Date(m.occurred_at).toLocaleString('en-BD',{timeZone:'Asia/Dhaka'})}</p><p className="whitespace-pre-wrap break-words">{m.body??''}</p></article>)}</div>}
 <div className="mt-4 grid gap-3">
 <h3 className="font-bold">Customer details</h3>
 <form action={updateContact} className="grid gap-2"><input type="hidden" name="conversation" value={chosen.id}/><label className="grid gap-1">Name<input className="border rounded-md p-2" name="name" defaultValue={person?.display_name??''} required maxLength={120}/></label><label className="grid gap-1">Confirmed Bangladesh mobile (optional)<input name="phone" className="border rounded-md p-2" type="tel" pattern="01[3-9][0-9]{8}" defaultValue={person?.supplied_phone?.replace(/^\+88/,'')??''}/></label><button className="btn-secondary">Save contact</button></form>
 <h3 className="font-bold">Reply to customer</h3>
 {enabled&&channelReady&&within&&!pending&&!outbound.error?<form action={sendReply} className="grid gap-2"><input type="hidden" name="id" value={randomUUID()}/><input type="hidden" name="conversation" value={chosen.id}/><textarea className="border rounded-md p-2" name="body" maxLength={1000} required placeholder="Write a customer service reply"/><label className="flex gap-2 items-start"><input type="checkbox" name="confirmed" required/>I reviewed this reply and its recipient.</label><button className="btn-primary">Send reply</button></form>:<p className="muted">{pending?'An unresolved send requires reconciliation. Do not resend.':!enabled||!channelReady?'Sending is disabled or the channel token is missing.':!within?'The 24-hour service window is closed. Use an approved customer-support channel.':'Reply service unavailable.'}</p>}
 {selected?.channel==='whatsapp'&&person?.supplied_phone&&/^\+8801[3-9][0-9]{8}$/.test(person.supplied_phone)&&<a className="btn-secondary" href={'https://wa.me/'+person.supplied_phone.slice(1)} target="_blank" rel="noopener noreferrer">Open WhatsApp chat manually</a>}
 {selected?.channel==='messenger'&&<a className="btn-secondary" href="https://business.facebook.com/latest/inbox/all" target="_blank" rel="noopener noreferrer">Open Meta Business Inbox manually</a>}
 </div><h3 className="font-bold mt-4">Related enquiries</h3>{leads.error?<p role="alert" className="error">Leads unavailable.</p>:<div className="grid gap-2 mt-2">{(leads.data??[]).map(l=><article key={l.id} className="admin-ops-stat"><p className="whitespace-pre-wrap break-words">{l.interest}</p><p className="muted">{l.stage}</p>{l.stage!=='lost'&&<Link className="btn-secondary mt-2" href={'/orders?lead='+l.id}>Confirm retail order from enquiry</Link>}</article>)}</div>}
 </section>}
 </div></AdminShell>
}

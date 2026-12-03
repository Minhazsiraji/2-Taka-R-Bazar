import Link from 'next/link'
import {randomUUID} from 'node:crypto'
import {redirect} from 'next/navigation'
import {revalidatePath} from 'next/cache'
import {InboxReadMarker,RefreshInbox,InboxAutoRefresh} from '@/components/inbox-read-marker'
import {AdminShell} from '@/components/admin-shell'
import {requireSuperAdmin} from '@/lib/auth'
import {suggestReply,type CatalogProduct} from '@/lib/sales-assistant'
export const dynamic='force-dynamic'
export const metadata={title:'2TBR CRM | Inbox',robots:{index:false,follow:false}}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Person={display_name?:string;supplied_phone?:string}
type Identity={id?:string;channel?:string;contact_id?:string;crm_contacts?:Person|Person[]}
async function inboxStamp(){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 const {data,error}=await db.from('crm_messages').select('id,received_at').eq('direction','inbound').order('received_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle()
 return error?null:data?data.received_at+':'+data.id:'empty'
}
async function markRead(conversation:string,ids:string[]){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 if(!uuid.test(conversation)||!Array.isArray(ids)||ids.length>100||ids.some(id=>typeof id!=='string'||!uuid.test(id)))return false
 const r=await db.rpc('crm_mark_inbox_read',{p_conversation:conversation,p_messages:ids})
 revalidatePath('/inbox')
 return !r.error
}
async function markUnread(f:FormData){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 const id=String(f.get('conversation')??'')
 if(!uuid.test(id))redirect('/inbox?reply=invalid')
 const r=await db.rpc('crm_mark_inbox_unread',{p_conversation:id})
 revalidatePath('/inbox');redirect('/inbox?reply='+(r.error?'read_failed':'marked_unread'))
}
type Queue={id:string;state:string;channel:string;display_name:string;supplied_phone:string|null;unread_count:number;last_activity:string;last_direction:string|null;preview:string|null;latest_is_test:boolean;needs_reply:boolean;replied:boolean;send_pending:boolean}
const filters=[['all','All'],['unread','Unread'],['read','Read'],['needs_reply','Needs reply'],['replied','Replied'],['pending','Send pending']] as const
const filterQuery=(q:any,f:string)=>f==='unread'?q.gt('unread_count',0):f==='read'?q.eq('unread_count',0):f==='needs_reply'?q.eq('needs_reply',true):f==='replied'?q.eq('replied',true):f==='pending'?q.eq('send_pending',true):q
const colors={unread:{background:'#dbeafe',color:'#1d4ed8'},read:{background:'#f1f5f9',color:'#475569'},needs:{background:'#ffedd5',color:'#9a3412'},replied:{background:'#dcfce7',color:'#166534'},pending:{background:'#f3e8ff',color:'#6b21a8'}}
function Status({label,kind}:{label:string;kind:keyof typeof colors}){return <span style={{...colors[kind],borderRadius:6,padding:'3px 8px',fontWeight:600,fontSize:12,whiteSpace:'nowrap'}}>{label}</span>}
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
export default async function Inbox({searchParams}:{searchParams:Promise<{conversation?:string;reply?:string;filter?:string;channel?:string;page?:string;history?:string}>}){
 const {supabase:db}=await requireSuperAdmin(),sp=await searchParams
 const filter=filters.some(([f])=>f===sp.filter)?sp.filter!:'all'
 const channel=['whatsapp','messenger'].includes(sp.channel??'')?sp.channel!:'all'
 const page=Math.max(1,Math.min(100000,Number.parseInt(sp.page??'1',10)||1)),history=Math.max(1,Math.min(100000,Number.parseInt(sp.history??'1',10)||1))
 const scoped=(q:any)=>channel==='all'?q:q.eq('channel',channel)
 const [result,counts,selection]=await Promise.all([
 filterQuery(scoped(db.from('crm_inbox_queue').select('*',{count:'exact'})),filter).order('last_activity',{ascending:false}).order('id',{ascending:true}).range((page-1)*50,page*50-1),
 Promise.all(filters.map(([f])=>filterQuery(scoped(db.from('crm_inbox_queue').select('id',{count:'exact',head:true})),f))),
 uuid.test(sp.conversation??'')?db.from('crm_conversations').select('id,state,created_at,crm_identities(id,channel,contact_id,crm_contacts(display_name,supplied_phone))').eq('id',sp.conversation!).maybeSingle():Promise.resolve({data:null,error:null})
 ])
 const chosen=selection.data??undefined
 const href=(f=filter,ch=channel,p=page,id=chosen?.id,h=1)=>'/inbox?'+new URLSearchParams({filter:f,channel:ch,page:String(p),...(id?{conversation:id,history:String(h)}:{})}).toString()
 const queue=(result.data??[]) as Queue[]
 const stamp=await inboxStamp()
 const identity=(c:typeof chosen)=>{const a=c?.crm_identities;return (Array.isArray(a)?a[0]:a) as unknown as Identity|null}
 const selected=identity(chosen)
 const [messages,leads,replyStatus,outbound]=await Promise.all([
 chosen?db.from('crm_messages').select('id,body,direction,occurred_at,is_test').eq('conversation_id',chosen.id).order('occurred_at',{ascending:false}).order('received_at',{ascending:false}).order('id',{ascending:false}).range((history-1)*100,history*100-1):Promise.resolve({data:[],error:null}),
 selected?.contact_id?db.from('crm_leads').select('id,source,stage,interest,is_test').eq('contact_id',selected.contact_id).eq('is_test',false).order('created_at',{ascending:false}).limit(20):Promise.resolve({data:[],error:null}),
 db.functions.invoke('crm-meta-reply',{body:{action:'status'}}),
 chosen?db.from('crm_outbound_requests').select('id,state,created_at').eq('conversation_id',chosen.id).order('created_at',{ascending:false}).limit(10):Promise.resolve({data:[],error:null})
 ])
 const latestCustomerMessage=(messages.data??[]).find(m=>m.direction==='inbound'&&!m.is_test)?.body??''
 const catalog=chosen&&latestCustomerMessage?await db.rpc('get_public_launch_catalog',{p_product_id:null}):{data:null,error:null}
 const draft=chosen&&latestCustomerMessage?suggestReply(latestCustomerMessage,catalog.error?null:(catalog.data??[]) as CatalogProduct[]):null
 const inboundIds=(messages.data??[]).filter(m=>m.direction==='inbound').map(m=>m.id)
 const receipts=inboundIds.length?await db.from('crm_inbox_reads').select('message_id').in('message_id',inboundIds):{data:[],error:null}
 const readIds=new Set((receipts.data??[]).map(r=>r.message_id))
 const unreadIds=receipts.error?[]:inboundIds.filter(id=>!readIds.has(id))
 const selectedQueue=chosen?await db.from('crm_inbox_queue').select('last_inbound,send_pending').eq('id',chosen.id).maybeSingle():{data:null,error:null}
 const person=Array.isArray(selected?.crm_contacts)?selected.crm_contacts[0]:selected?.crm_contacts
 const linked=selected?.id?await db.from('crm_verified_customer_links').select('profile_id').eq('identity_id',selected.id).is('revoked_at',null).maybeSingle():{data:null,error:null}
 const connected=linked.data?.profile_id?await db.from('crm_verified_customer_links').select('identity_id,channel').eq('profile_id',linked.data.profile_id).is('revoked_at',null):{data:[],error:null}
 const linkedOrders=linked.data?.profile_id?await db.from('launch_orders').select('id,status,payment_status,fulfillment_stage').eq('customer_id',linked.data.profile_id).eq('is_test',false).order('created_at',{ascending:false}).limit(10):{data:[],error:null}
 const relatedConversations=connected.data?.length?await db.from('crm_conversations').select('id,identity_id').in('identity_id',connected.data.map(r=>r.identity_id)):{data:[],error:null}
 const enabled=replyStatus.data?.enabled===true&&!replyStatus.error
 const channelReady=selected?.channel==='whatsapp'?replyStatus.data?.configured?.whatsapp===true:replyStatus.data?.configured?.messenger===true
 const latestInbound=selectedQueue.data?.last_inbound?{occurred_at:selectedQueue.data.last_inbound}:null
 const within=latestInbound&&Date.now()-new Date(latestInbound.occurred_at).getTime()>=0&&Date.now()-new Date(latestInbound.occurred_at).getTime()<86100000
 const pending=selectedQueue.error||selectedQueue.data?.send_pending===true||(outbound.data??[]).some(o=>o.state==='sending'||o.state==='uncertain')
 const notices:Record<string,string>={accepted:'Meta accepted the reply; delivery is not yet confirmed.',rejected:'Meta rejected the reply. Check provider access before retrying.',uncertain:'Delivery result uncertain. Do not resend until reconciled.',disabled:'API replies are not enabled.',not_configured:'This channel or number is not configured for replies.',window_or_access:'Reply window expired or access denied.',duplicate_or_pending:'Duplicate or unresolved send blocked.',unsupported_recipient:'Recipient requires additional provider identity support.',unavailable:'Reply service unavailable.',invalid:'Check required details.',marked_unread:'Conversation marked unread.',read_failed:'Read status could not be saved.',contact_saved:'Contact saved.',contact_failed:'Contact update failed.'}
 return <AdminShell><div className="grid gap-5">
 <header className="card"><p className="card-title">2TBR · Customer conversations</p><h1 className="text-3xl font-black">Unified inbox</h1><p className="muted mt-2">Incoming text messages from authorized Meta business assets appear here after webhook configuration. Owner-initiated replies require a connected sending account and an open service window. No automatic outbound replies or order creation. An enquiry is not a confirmed order.</p><div className="mt-3 flex flex-wrap gap-2"><Link className="btn-primary" href="/orders">Create manual order</Link><Link className="btn-secondary" href="/leads">Lead pipeline</Link></div></header>
 {sp.reply&&notices[sp.reply]&&<p role="status" className="notice">{notices[sp.reply]}</p>}
 <section className="card"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="section-title">Conversations</h2><RefreshInbox/></div>{stamp!==null&&<InboxAutoRefresh stamp={stamp} selected={!!chosen} check={inboxStamp}/>}
 <p className="muted mt-2">Read status is internal to CRM. Replied means an accepted CRM reply, not confirmed recipient delivery. Replies sent outside CRM are not tracked.</p>
 <div className="flex flex-wrap gap-2 mt-3">{filters.map(([f,label],i)=><Link key={f} prefetch={false} href={href(f,channel,1)} className={filter===f?'btn-primary':'btn-secondary'}>{label} ({counts[i]?.error?'—':counts[i]?.count??0})</Link>)}</div>
 <div className="flex flex-wrap gap-2 mt-3">{[['all','All channels'],['whatsapp','WhatsApp'],['messenger','Messenger']].map(([ch,label])=><Link key={ch} prefetch={false} href={href(filter,ch,1)} className={channel===ch?'btn-primary':'btn-secondary'}>{label}</Link>)}</div>
 {result.error?<p role="alert" className="error">Conversation queue unavailable.</p>:!queue.length?<p className="muted mt-3">No matching conversations.</p>:<div className="grid gap-2 mt-3">{queue.map(c=><Link key={c.id} prefetch={false} href={href(filter,channel,page,c.id)} className="admin-ops-stat" style={{borderLeft:'4px solid '+(c.send_pending?'#9333ea':c.unread_count?'#2563eb':c.needs_reply?'#ea580c':c.replied?'#16a34a':'#94a3b8'),outline:c.id===chosen?.id?'2px solid #0f766e':undefined}}><div className="flex flex-wrap justify-between gap-2"><strong>{c.display_name??'Unknown contact'}</strong><div className="flex flex-wrap gap-1"><Status label={c.unread_count?c.unread_count+' unread':'Read'} kind={c.unread_count?'unread':'read'}/>{c.send_pending?<Status label="Send pending" kind="pending"/>:c.needs_reply?<Status label="Needs reply" kind="needs"/>:c.replied?<Status label="Replied" kind="replied"/>:null}</div></div><p className="muted">{c.channel} · {c.supplied_phone??'Phone not shared'} · {new Date(c.last_activity).toLocaleString('en-BD',{timeZone:'Asia/Dhaka'})}</p><p className="truncate">{c.latest_is_test?'TEST · ':''}{c.last_direction==='outbound'?'You: ':''}{c.preview??'No message'}</p></Link>)}</div>}
 <div className="mt-3 flex flex-wrap gap-2 items-center">{page>1&&<Link className="btn-secondary" href={href(filter,channel,page-1)}>Previous</Link>}<span className="muted">Page {page} · {result.count??0} matching conversations</span>{(result.count??0)>page*50&&<Link className="btn-secondary" href={href(filter,channel,page+1)}>Next</Link>}</div>
 </section>
 {chosen&&<section className="card"><div className="flex flex-wrap justify-between gap-2"><h2 className="section-title">Message history · {selected?.channel}</h2><form action={markUnread}><input type="hidden" name="conversation" value={chosen.id}/><button className="btn-secondary">Mark unread</button></form></div>
 {receipts.error?<p role="alert" className="error">Read tracking unavailable.</p>:<InboxReadMarker key={chosen.id+':'+history} conversation={chosen.id} ids={unreadIds} mark={markRead}/>}
 <div className="flex gap-2 mt-2">{history>1&&<Link className="btn-secondary" href={href(filter,channel,page,chosen.id,history-1)}>Newer messages</Link>}{(messages.data??[]).length===100&&<Link className="btn-secondary" href={href(filter,channel,page,chosen.id,history+1)}>Older messages</Link>}</div>
 {messages.error?<p role="alert" className="error">Messages unavailable.</p>:<div className="grid gap-2 mt-3">{[...(messages.data??[])].reverse().map(m=><article key={m.id} className="admin-ops-stat" style={{borderLeft:m.direction==='inbound'&&!readIds.has(m.id)?'4px solid #2563eb':undefined}}><p className="muted text-sm">{m.is_test?'TEST · ':''}{m.direction} · {m.direction==='inbound'?(receipts.error?'Read status unknown':readIds.has(m.id)?'Read':'Unread'):'Accepted reply'} · {new Date(m.occurred_at).toLocaleString('en-BD',{timeZone:'Asia/Dhaka'})}</p><p className="whitespace-pre-wrap break-words">{m.body??''}</p></article>)}</div>}
 <div className="mt-4 grid gap-3">
 <h3 className="font-bold">Customer details</h3>
 <div className="admin-ops-stat grid gap-2"><strong>Verified website identity</strong>
 {linked.error?<p>Link status unavailable.</p>:!linked.data?<p className="muted">Not linked. Ask the customer to connect their own chat in Website Account &gt; Login &amp; security. Do not infer ownership from a phone number.</p>:<>
 <p>Verified by the signed-in website customer. Related channels: {connected.error?'Unavailable':(connected.data??[]).map(c=>c.channel).join(', ')}</p>
 {relatedConversations.error?<p>Related chats unavailable.</p>:<div className="flex flex-wrap gap-2">{(relatedConversations.data??[]).filter(c=>c.id!==chosen.id).map(c=><Link key={c.id} href={'/inbox?conversation='+c.id} className="btn-secondary">{(connected.data??[]).find(i=>i.identity_id===c.identity_id)?.channel??'Social'} conversation</Link>)}</div>}
 <p className="font-bold">Recent website orders</p>{linkedOrders.error?<p>Order lookup unavailable.</p>:!(linkedOrders.data??[]).length?<p className="muted">No linked non-test website orders.</p>:(linkedOrders.data??[]).map(o=><p key={o.id}><Link href={'/website-orders?order='+o.id}>#{o.id.slice(0,8)}</Link> · {o.status} / {o.fulfillment_stage} / {o.payment_status}</p>)}
 </>}
 </div>
 <form action={updateContact} className="grid gap-2"><input type="hidden" name="conversation" value={chosen.id}/><label className="grid gap-1">Name<input className="border rounded-md p-2" name="name" defaultValue={person?.display_name??''} required maxLength={120}/></label><label className="grid gap-1">Confirmed Bangladesh mobile (optional)<input name="phone" className="border rounded-md p-2" type="tel" pattern="01[3-9][0-9]{8}" defaultValue={person?.supplied_phone?.replace(/^\+88/,'')??''}/></label><button className="btn-secondary">Save contact</button></form>
 <details className="admin-ops-stat"><summary className="font-semibold">Optional ad measurement disclosure</summary><p className="muted text-sm">For customers who want to allow conversion measurement, copy this exact disclosure into their normal reply. Never make shopping or assistance conditional on agreement. Only their own subsequent reply enables measurement. A STOP reply revokes permission.</p><textarea readOnly rows={5} className="w-full border rounded-md p-2 mt-2" value="Optional: 2TBR can share your messaging identifier, hashed mobile number when verified, and qualified enquiry or paid order value with Meta to measure ads. Reply 2TBR ADS ALLOW to agree, or 2TBR ADS STOP to withdraw. Shopping and support do not depend on agreement. Privacy: https://2takarbazar.com/privacy"/></details>
<h3 className="font-bold">Reply to customer</h3>{draft&&<div className="admin-ops-stat grid gap-2"><strong>Sales assistant suggestion (review required)</strong><p className="muted">Intent: {draft.intent} · {draft.handover?"Human review required":"Catalog-based draft"}. No automatic sends.</p><p className="whitespace-pre-wrap break-words">{draft.reply}</p></div>}
 {enabled&&channelReady&&within&&!pending&&!outbound.error?<form action={sendReply} className="grid gap-2"><input type="hidden" name="id" value={randomUUID()}/><input type="hidden" name="conversation" value={chosen.id}/><textarea className="border rounded-md p-2" name="body" maxLength={1000} required placeholder="Write a customer service reply" key={chosen.id} defaultValue={draft?.reply.slice(0,1000)??""}/><label className="flex gap-2 items-start"><input type="checkbox" name="confirmed" required/>I reviewed this reply and its recipient.</label><button className="btn-primary">Send reply</button></form>:<p className="muted">{pending?'An unresolved send requires reconciliation. Do not resend.':!enabled||!channelReady?'Sending is disabled or the channel token is missing.':!within?'The 24-hour service window is closed. Use an approved customer-support channel.':'Reply service unavailable.'}</p>}
 {selected?.channel==='whatsapp'&&person?.supplied_phone&&/^\+8801[3-9][0-9]{8}$/.test(person.supplied_phone)&&<a className="btn-secondary" href={'https://wa.me/'+person.supplied_phone.slice(1)} target="_blank" rel="noopener noreferrer">Open WhatsApp chat manually</a>}
 {selected?.channel==='messenger'&&<a className="btn-secondary" href="https://business.facebook.com/latest/inbox/all" target="_blank" rel="noopener noreferrer">Open Meta Business Inbox manually</a>}
 </div><h3 className="font-bold mt-4">Related enquiries</h3>{leads.error?<p role="alert" className="error">Leads unavailable.</p>:<div className="grid gap-2 mt-2">{(leads.data??[]).map(l=><article key={l.id} className="admin-ops-stat"><p className="whitespace-pre-wrap break-words">{l.interest}</p><p className="muted">{l.stage}</p>{l.stage!=='lost'&&<Link className="btn-secondary mt-2" href={'/orders?lead='+l.id}>Confirm retail order from enquiry</Link>}</article>)}</div>}
 </section>}
 </div></AdminShell>
}

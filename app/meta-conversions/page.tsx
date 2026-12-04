import Link from 'next/link'
import {redirect} from 'next/navigation'
import {AdminShell} from '@/components/admin-shell'
import {requireSuperAdmin} from '@/lib/auth'
import {sendSocialConversion} from '@/lib/social-conversions'
export const dynamic='force-dynamic'
export const metadata={title:'2TBR CRM | Meta conversions',robots:{index:false,follow:false}}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
async function sync(f:FormData){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 const id=String(f.get('id')??''),event=String(f.get('event')??''),channel=String(f.get('channel')??'')
 if(!uuid.test(id)||!['LeadSubmitted','Purchase'].includes(event)||!['messenger','whatsapp'].includes(channel))redirect('/meta-conversions?result=invalid')
 const result=await sendSocialConversion(db,id,event as 'LeadSubmitted'|'Purchase',channel)
 redirect('/meta-conversions?result='+encodeURIComponent(result))
}
async function initializeDatasets(){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 try{
  const r=await db.functions.invoke('crm-meta-conversions',{body:{action:'initialize'}})
  const states=Array.isArray(r.data?.channels)?r.data.channels.map((c:{channel:string;state:string;dataset?:string;code?:number})=>c.channel+': '+c.state+(c.dataset?' ('+c.dataset+')':'')+(c.code?' [Meta code '+c.code+']':'')).join('; '):'unavailable'
  return redirect('/meta-conversions?result='+encodeURIComponent(states))
 }catch(e){throw e}
}
export default async function MetaConversions({searchParams}:{searchParams:Promise<{result?:string}>}){
 const {supabase:db}=await requireSuperAdmin(),sp=await searchParams
 const since=new Date(Date.now()-7*86400000).toISOString()
 const [status,events,leads,orders,website]=await Promise.all([
 db.functions.invoke('crm-meta-conversions',{body:{action:'status'}}),
 db.from('crm_capi_events').select('id,source_id,event_name,channel,state,event_time,finished_at').order('created_at',{ascending:false}).limit(100),
 db.from('crm_leads').select('id,source,stage,updated_at').eq('is_test',false).eq('capture_method','provider').in('source',['messenger','whatsapp']).in('stage',['qualified','awaiting_commitment','awaiting_confirmation','awaiting_payment']).gte('updated_at',since).limit(100),
 db.from('crm_manual_orders').select('id,source,status,payment_status,updated_at').eq('is_test',false).eq('status','delivered').eq('payment_status','verified').in('source',['messenger','whatsapp']).gte('updated_at',since).limit(100),
 db.rpc('meta_website_health')])
 const channels=Array.isArray(status.data?.channels)?status.data.channels as {channel:string;state:string;dataset:string|null;code:number|null;http?:number|null;shape?:string|null;count?:number|null}[]:[]
 const sources=[...(leads.data??[]).map(l=>({id:l.id,channel:l.source,event:'LeadSubmitted'})),...(orders.data??[]).map(o=>({id:o.id,channel:o.source,event:'Purchase'}))]
 return <AdminShell><div className="grid gap-5">
 <header className="card"><h1 className="text-3xl font-black">Meta business messaging conversions</h1><p className="muted">Separate from website measurement. Server-verified qualified enquiries and paid, delivered social orders only. Customer disclosure and agreement required; no test sales. No automatic retry after an uncertain provider send.</p><Link className="btn-secondary mt-3" href="/dashboard">Sales overview</Link></header>
 <section className="card"><h2 className="section-title">Website measurement — last 7 days</h2><Link href="/website-funnel" className="btn-secondary mt-2">Website funnel across all traffic</Link><p className="muted">Server receipts are evidence of Meta API acceptance, not proof of browser delivery, attribution or Meta deduplication. No customer identifiers or advertising payloads are stored in the funnel receipt register.</p>{website.error?<p role="alert">Website health unavailable.</p>:<><p>Order conversion automation: {website.data?.enabled?'Enabled':'Disabled'} · Eligible consent records: {Number(website.data?.eligible_consent_count??0)}</p>{(['funnel','conversions'] as const).map(kind=><div key={kind} className="mt-3"><h3 className="font-bold">{kind==='funnel'?'Website funnel CAPI':'Order Lead and Purchase CAPI'}</h3>{!Array.isArray(website.data?.[kind])||!website.data[kind].length?<p className="muted">No recorded receipts in this period.</p>:<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th>Event</th><th>State</th><th>Count</th></tr></thead><tbody>{website.data[kind].map((row:{event_name:string;state:string;count:number})=><tr key={row.event_name+row.state}><td>{row.event_name}</td><td>{row.state}</td><td>{row.count}</td></tr>)}</tbody></table></div>}</div>)}</>}</section>
 <section className="card"><h2 className="section-title">Connection checks (no event sent)</h2><p className="muted">Initialize the business messaging data source through Meta only if the connection is missing. This does not create a campaign, send an event, or incur ad spend.</p><form action={initializeDatasets} className="mt-2"><button className="btn-secondary" type="submit">Connect business messaging datasets</button></form>{status.error||!channels.length?<p role="alert">Connection status unavailable.</p>:<div className="grid gap-3 sm:grid-cols-2">{channels.map(c=><div key={c.channel} className="admin-ops-stat"><strong>{c.channel}</strong><p>Dataset mapping: {c.state}</p><p>Dataset: {c.dataset??'Not verified'}</p>{c.code&&<p>Meta error code: {c.code}</p>}{c.http&&<p>HTTP: {c.http}</p>}{c.shape&&<p>Response fields: {c.shape}</p>}{c.count!=null&&<p>Dataset matches: {c.count}</p>}<p className="muted">Mapping does not prove conversion acceptance.</p></div>)}</div>}</section>
 {sp.result&&<p className="notice" role="status">Conversion result: {sp.result}</p>}
 <section className="card"><h2 className="section-title">Recent conversion attempts</h2>{events.error?<p role="alert">Attempt history unavailable.</p>:!(events.data??[]).length?<p>No claimed conversion events.</p>:<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th>Record</th><th>Channel</th><th>Event</th><th>State</th></tr></thead><tbody>{(events.data??[]).map(e=><tr key={e.id}><td>{e.source_id.slice(0,8)}</td><td>{e.channel}</td><td>{e.event_name}</td><td>{e.state}</td></tr>)}</tbody></table></div>}</section>
 <section className="card"><h2 className="section-title">Eligible source review</h2><p className="muted">Recent sources only. A sync request cannot bypass consent, identity, freshness, attribution or duplicate checks. Use this after resolving a missing dataset mapping; claimed events must be reconciled rather than resent.</p>{leads.error||orders.error||events.error?<p role="alert">Source review unavailable.</p>:<div className="grid gap-2">{sources.length===0&&<p>No recent qualifying source records.</p>}{sources.map(s=>{const existing=(events.data??[]).find(e=>e.source_id===s.id&&e.event_name===s.event);return <article className="admin-ops-stat" key={s.id+s.event}><p>#{s.id.slice(0,8)} · {s.channel} · {s.event}</p>{existing?<p>{existing.state}</p>:<form action={sync}><input type="hidden" name="id" value={s.id}/><input type="hidden" name="event" value={s.event}/><input type="hidden" name="channel" value={s.channel}/><button className="btn-secondary" type="submit">Check eligibility and sync</button></form>}</article>})}</div>}</section>
 </div></AdminShell>
}

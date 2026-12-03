import Link from 'next/link'
import { randomUUID } from 'node:crypto'
import { redirect } from 'next/navigation'
import { AdminShell } from '@/components/admin-shell'
import { requireSuperAdmin } from '@/lib/auth'
import {sendSocialConversion} from '@/lib/social-conversions'

export const dynamic = 'force-dynamic'
export const metadata = { title: '2TBR CRM | Leads', robots: {index:false, follow:false} }
const sources = ['messenger','whatsapp','website','app','manual','unknown'] as const
const stages = ['new','contacted','qualified','awaiting_commitment','awaiting_confirmation','awaiting_payment','lost'] as const
const label = (s:string) => s.replaceAll('_',' ')
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const field = (form:FormData,key:string) => String(form.get(key)??'').trim()
const route = '/leads'
function normalizePhone(raw:string) {
 const p = raw.replace(/[\s()-]/g,'')
 if (!p) return ''
 if (/^01[3-9]\d{8}$/.test(p)) return '+88'+p
 if (/^8801[3-9]\d{8}$/.test(p)) return '+'+p
 if (/^\+8801[3-9]\d{8}$/.test(p)) return p
 return null
}
async function createLead(form:FormData) {
 'use server'
 const {supabase:db} = await requireSuperAdmin()
 const id=field(form,'id'), name=field(form,'name'), phone=normalizePhone(field(form,'phone')), source=field(form,'source'), interest=field(form,'interest')
 if(!uuid.test(id)||!name||name.length>120||phone===null||!sources.some(s=>s===source)||!interest||interest.length>500) redirect(route+'?result=invalid')
 const result=await db.rpc('crm_create_manual_lead',{p_id:id,p_name:name,p_phone:phone||null,p_source:source,p_interest:interest})
 redirect(route+(result.error?'?result=failed':'?result=created'))
}
async function changeStage(form:FormData) {
 'use server'
 const {supabase:db} = await requireSuperAdmin()
 const id=field(form,'id'), stage=field(form,'stage')
 if(!uuid.test(id)||!stages.some(s=>s===stage)) redirect(route+'?result=invalid')
 const result=await db.from('crm_leads').update({stage,updated_at:new Date().toISOString()}).eq('id',id).select('id,source').maybeSingle()
 const capi=!result.error&&result.data&&stage==='qualified'?await sendSocialConversion(db,id,'LeadSubmitted',result.data.source):'not_attempted'
 redirect(route+(result.error||!result.data?'?result=failed':'?result=updated')+'&capi='+encodeURIComponent(capi))
}
export default async function LeadsPage({searchParams}:{searchParams:Promise<{result?:string;capi?:string}>}) {
 const {supabase:db}=await requireSuperAdmin()
 const sp=await searchParams,result=sp.result
 const [leadRows,counts] = await Promise.all([
  db.from('crm_leads').select('id,source,capture_method,interest,stage,created_at,is_test,crm_contacts(display_name,supplied_phone)').eq('is_test',false).order('created_at',{ascending:false}).limit(100),
  Promise.all(stages.map(stage=>db.from('crm_leads').select('id',{count:'exact',head:true}).eq('stage',stage)))
 ])
 const available=!leadRows.error && counts.every(x=>!x.error)
 const messages:Record<string,string>={created:'Manual lead recorded.',updated:'Lead stage updated.',invalid:'Invalid input. Check the fields and try again.',failed:'The requested change could not be verified. Refresh and check the records before retrying.'}
 return <AdminShell><div className="grid gap-5">
  <header className="card"><p className="card-title">2TBR · CRM V1.1</p><h1 className="text-3xl font-black">Lead management</h1><p className="muted mt-2">Record enquiries manually until channel integrations are verified. A lead is not an order, and a supplied phone number is not verified identity.</p><Link href="/dashboard" className="btn-secondary mt-3">Sales overview</Link></header>
  {sp.capi&&sp.capi!=='not_attempted'&&<p role="status" className="notice">Meta lead event: {sp.capi}. Lead changes are saved independently.</p>}
  {result && messages[result] && <p role="status" className={result==='invalid'||result==='failed'?'error':'notice'}>{messages[result]}</p>}
  {!available ? <div className="error" role="alert">CRM lead storage is not available. No manual leads can be submitted until the isolated schema is validated and configured.</div> : <>
   <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Lead stages">
    {stages.map((stage,i)=><div key={stage} className="admin-ops-stat"><p className="card-title">{label(stage)}</p><strong className="metric block">{counts[i].count??'Unavailable'}</strong></div>)}
   </section>
   <section className="card"><h2 className="section-title">New enquiry</h2>
    <form action={createLead} className="mt-3 grid gap-3">
     <input type="hidden" name="id" value={randomUUID()}/>
     <label className="grid gap-1">Customer name<input className="border rounded-md p-2" name="name" required maxLength={120}/></label>
     <label className="grid gap-1">Bangladesh mobile (optional, unverified)<input className="border rounded-md p-2" name="phone" type="tel" maxLength={24}/></label>
     <label className="grid gap-1">Reported source<select className="border rounded-md p-2" name="source" defaultValue="manual">{sources.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
     <label className="grid gap-1">Product / enquiry<textarea className="border rounded-md p-2" name="interest" required maxLength={500} rows={3}/></label>
     <button className="btn-primary" type="submit">Record manual lead</button>
    </form>
   </section>
   <section className="card"><h2 className="section-title">Recent leads</h2><p className="muted">Latest 100 records; stage counts above are not limited to this list. Won status is reserved for verified order linkage in a later release.</p>
    {!leadRows.data?.length?<p className="muted mt-3">No leads recorded yet.</p>:<div className="mt-3 grid gap-3">
     {leadRows.data.map(lead=>{const joined=lead.crm_contacts as unknown;const person=(Array.isArray(joined)?joined[0]:joined) as {display_name?:string; supplied_phone?:string}|null;return <article className="admin-ops-stat" key={lead.id}>
      <div className="font-bold">{person?.display_name??'Contact unavailable'}</div><div className="muted text-sm">{person?.supplied_phone??'No phone'} · {label(lead.source)} · {label(lead.capture_method)}</div><p className="mt-2 whitespace-pre-wrap break-words">{lead.interest}</p>
      {['whatsapp','messenger','manual'].includes(lead.source)&&lead.stage!=='lost'&&<Link className="btn-primary mt-2 inline-block" href={'/orders?lead='+lead.id}>Create retail order</Link>}
      <form action={changeStage} className="mt-3 flex flex-wrap items-center gap-2"><input name="id" type="hidden" value={lead.id}/><label className="flex items-center gap-2">Stage<select name="stage" defaultValue={lead.stage} className="rounded-md border p-2">{stages.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label><button className="btn-secondary" type="submit">Save</button></form>
     </article>})}
    </div>}
   </section>
  </>}
 </div></AdminShell>
}

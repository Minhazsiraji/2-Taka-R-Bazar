import Link from 'next/link'
import {redirect} from 'next/navigation'
import {revalidatePath} from 'next/cache'
import {AdminShell} from '@/components/admin-shell'
import {requireSuperAdmin} from '@/lib/auth'
import {sendVerifiedWebsiteNotice} from '@/lib/verified-website-notices'
export const dynamic='force-dynamic'
export const metadata={title:'2TBR CRM | Deal and Pool settlement',robots:{index:false,follow:false}}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const money=(n:unknown)=>'৳'+Number(n).toLocaleString('en-BD',{maximumFractionDigits:2})
async function settle(f:FormData){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 const id=String(f.get('id')??''),action=String(f.get('action')??''),raw=String(f.get('amount')??'').trim(),amount=Number(raw),note=String(f.get('note')??'').trim()
 if(!uuid.test(id)||f.get('attested')!=='on')redirect('/settlements?result=invalid')
 const {data:q,error}=await db.from('simple_sale_cycle_quotes').select('status,fulfillment,delivery_fee,product_total').eq('id',id).eq('is_test',false).maybeSingle()
 if(error||!q)redirect('/settlements?result=failed')
 let result
 if(action==='fee'&&['awaiting_delivery','quoted'].includes(q.status)&&q.fulfillment&&raw&&Number.isFinite(amount)&&amount>=0&&amount<=10000&&(q.fulfillment!=='pickup'||amount===0)){
  result=await db.rpc('admin_quote_simple_sale_delivery',{p_quote:id,p_delivery_fee:amount})
 }else if(action==='verify'&&q.status==='payment_submitted'&&raw&&Number.isFinite(amount)&&amount>0&&Math.round(amount*100)===Math.round((Number(q.product_total)+Number(q.delivery_fee))*100)){
  result=await db.rpc('admin_verify_simple_sale_payment',{p_quote:id,p_verified_amount:amount,p_bank_confirmed:true})
 }else if(action==='correct'&&q.status==='payment_submitted'&&note.length>=10&&note.length<=500){
  result=await db.rpc('admin_request_simple_sale_payment_correction',{p_quote:id,p_reason:note})
 }else redirect('/settlements?result=invalid')
 const notice=result.error?'not_attempted':await sendVerifiedWebsiteNotice(db,'quote',id,action==='fee'?'quote_ready':action==='verify'?'shared_verified':'payment_correction')
 revalidatePath('/settlements');revalidatePath('/website-orders');revalidatePath('/dashboard');revalidatePath('/all-orders')
 redirect('/settlements?result='+(result.error?'failed':'updated')+'&notice='+encodeURIComponent(notice))
}
export default async function Settlements({searchParams}:{searchParams:Promise<{result?:string;status?:string;page?:string;notice?:string}>}){
 const {supabase:db}=await requireSuperAdmin(),sp=await searchParams
 const states=['all','awaiting_delivery','quoted','accepted','payment_submitted','verified','cancelled','test_archive']
 const status=states.includes(sp.status??'')?sp.status!:'all',page=Math.max(1,Math.min(100000,Number.parseInt(sp.page??'1',10)||1))
 let query=db.from('simple_sale_cycle_quotes').select('id,cycle_id,status,product_total,delivery_fee,fulfillment,contact_name,contact_phone,payment_reference,order_id,updated_at',{count:'exact'})
 query=query.eq('is_test',status==='test_archive')
 if(status!=='all'&&status!=='test_archive')query=query.eq('status',status)
 const r=await query.order('updated_at',{ascending:false}).order('id').range((page-1)*50,page*50-1)
 const cycles=[...new Set((r.data??[]).map(q=>q.cycle_id))]
 const c=cycles.length?await db.from('simple_sale_cycles').select('id,offer_id,community_id,cycle_number,locked_threshold,status').in('id',cycles):{data:[],error:null}
 const offers=[...new Set((c.data??[]).map(x=>x.offer_id))]
 const o=offers.length?await db.from('simple_sale_offers').select('id,title,kind').in('id',offers):{data:[],error:null}
 const cm=new Map((c.data??[]).map(x=>[x.id,x])),om=new Map((o.data??[]).map(x=>[x.id,x]))
 const href=(s:string,p=1)=>'/settlements?status='+s+'&page='+p
 return <AdminShell><div className="grid gap-4"><header className="card"><p className="card-title">2TBR · Shared purchases</p><h1 className="text-3xl font-black">Deal &amp; Pool settlement</h1><p className="muted mt-2">Review locked community prices, confirm delivery charges, request transfer corrections and independently verify actual receipts. Quotes are not sales. Existing settlement rules remain authoritative.</p><div className="flex flex-wrap gap-2 mt-3">{states.map(s=><Link key={s} href={href(s)} className={s===status?'btn-primary':'btn-secondary'}>{s.replaceAll('_',' ')}</Link>)}</div></header>
 {sp.notice&&sp.notice!=='not_attempted'&&<p role="status" className="notice">{sp.notice==='accepted'?'Transactional chat update accepted by Meta (delivery not yet verified).':sp.notice==='uncertain'?'Order saved; chat send uncertain. Do not resend automatically.':'Order saved; chat update status: '+sp.notice+'. In-app updates remain available.'}</p>}
 {sp.result&&<p role="status" className={sp.result==='updated'?'notice':'error'}>{sp.result==='updated'?'Settlement updated.':'Action not accepted. Refresh and check quote state, actual receipt and independent reviewer requirements.'}</p>}
 {r.error||c.error||o.error?<p role="alert" className="error">Settlement data unavailable.</p>:<section className="card"><p className="muted">Known historical test quotes are excluded from live queues. Use Test archive for audit history.</p><div className="grid gap-3 mt-3">{(r.data??[]).map(q=>{const cycle=cm.get(q.cycle_id),offer=cycle?om.get(cycle.offer_id):null;return <article key={q.id} className="admin-ops-stat grid gap-2"><div className="flex flex-wrap justify-between gap-2"><strong>{offer?.title??'Shared purchase'} · #{q.id.slice(0,8).toUpperCase()}</strong><span>{q.status.replaceAll('_',' ')}</span></div><p className="muted">{offer?.kind??'Unknown offer'} · Cycle {cycle?.cycle_number??'—'} · Locked tier {cycle?.locked_threshold??'—'}</p><p>{q.contact_name??'Contact not supplied'} · {q.contact_phone??'Phone not supplied'}</p><p>Products {money(q.product_total)} · {q.fulfillment??'Delivery choice pending'} · Delivery {q.delivery_fee==null?'Awaiting quote':money(q.delivery_fee)}</p><strong>{q.delivery_fee==null?'Total awaiting confirmation':money(Number(q.product_total)+Number(q.delivery_fee))}</strong>
 {q.payment_reference&&<p>Submitted reference: {q.payment_reference}</p>}
 {q.order_id?<Link className="btn-secondary" href={'/website-orders?order='+q.order_id}>Manage confirmed order</Link>:cycle?.status==='closed'&&((['awaiting_delivery','quoted'].includes(q.status)&&q.fulfillment)||q.status==='payment_submitted')?<form action={settle} className="grid gap-2"><input type="hidden" name="id" value={q.id}/>{['awaiting_delivery','quoted'].includes(q.status)?<label className="grid gap-1">Delivery charge<input name="amount" type="number" min={0} max={q.fulfillment==='pickup'?0:10000} step="0.01" defaultValue={q.fulfillment==='pickup'?0:q.delivery_fee??''} className="border rounded-md p-2"/></label>:<><label className="grid gap-1">Actual amount received (required to verify)<input name="amount" type="number" min="0.01" step="0.01" className="border rounded-md p-2"/></label><label className="grid gap-1">Correction reason (if needed)<textarea name="note" maxLength={500} className="border rounded-md p-2"/></label></>}
 <label className="flex gap-2"><input type="checkbox" name="attested" required/>I confirm the agreed delivery fee or have independently checked the actual transfer and reference; no test payments.</label><div className="flex flex-wrap gap-2">{q.status==='payment_submitted'?<><button name="action" value="verify" className="btn-primary">Verify actual receipt</button><button name="action" value="correct" className="btn-secondary">Request correction</button></>:<button name="action" value="fee" className="btn-primary">Confirm delivery fee</button>}</div></form>:null}</article>})}</div>{!r.data?.length&&<p>No matching settlement quotes.</p>}<div className="flex gap-2 mt-3">{page>1&&<Link href={href(status,page-1)}>Previous</Link>}<span>Page {page} · {r.count??0} quotes</span>{(r.count??0)>page*50&&<Link href={href(status,page+1)}>Next</Link>}</div></section>}
 </div></AdminShell>
}

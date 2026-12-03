import Link from 'next/link'
import {randomUUID} from 'node:crypto'
import {redirect} from 'next/navigation'
import {revalidatePath} from 'next/cache'
import {AdminShell} from '@/components/admin-shell'
import {requireSuperAdmin} from '@/lib/auth'
import {sendSocialConversion} from '@/lib/social-conversions'
export const dynamic='force-dynamic'
export const metadata={title:'2TBR CRM | Orders',robots:{index:false,follow:false}}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const field=(f:FormData,k:string)=>String(f.get(k)??'').trim()
const money=(n:number)=>'৳'+Number(n).toLocaleString('en-BD',{maximumFractionDigits:2})
async function sendOrderNotice(db:Awaited<ReturnType<typeof requireSuperAdmin>>['supabase'],id:string,event:string,optIn=false){
 try{
 const prep=await db.rpc('crm_prepare_order_notice',{p_id:id,p_event:event,p_opt_in:optIn})
 if(prep.error)return 'unavailable'
 const p=prep.data
 if(p?.state!=='prepared')return String(p?.state??'unavailable')
 let state='uncertain'
 try{
 const reply=await db.functions.invoke('crm-meta-reply',{body:{action:'reply',id:p.id,conversation:p.conversation,text:p.text,confirmed:true}})
 if(!reply.error)state=reply.data?.status==='accepted'?'accepted':reply.data?.status==='rejected'?'rejected':reply.data?.status==='uncertain'?'uncertain':'blocked'
 }catch{/* Never retry an uncertain provider send. */}
 const finish=await db.rpc('crm_finish_order_notice',{p_id:p.id,p_state:state})
 return finish.error?'uncertain':state
 }catch{return 'unavailable'}
}
async function createOrder(f:FormData){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 const id=field(f,'id'),lead=field(f,'lead'),source=field(f,'source'),name=field(f,'name'),phone=field(f,'phone'),address=field(f,'address'),community=field(f,'community'),method=field(f,'method'),fee=field(f,'fee')
 const lines=[...f.entries()].filter(([k,v])=>k.startsWith('qty:')&&Number(v)>0).map(([k,v])=>({product_id:k.slice(4),quantity:Number(v),unit_price:Number(field(f,'price:'+k.slice(4)))}))
 if(!uuid.test(id)||lead&&!uuid.test(lead)||(community&&!uuid.test(community))||!['whatsapp','messenger','manual'].includes(source)||!['cod','bkash'].includes(method)||!/^01[3-9][0-9]{8}$/.test(phone)||name.length<2||name.length>120||address.length<10||address.length>350||!fee||!Number.isFinite(Number(fee))||Number(fee)<0||lines.length<1||lines.length>6||lines.some(l=>!uuid.test(l.product_id)||!Number.isInteger(l.quantity)||l.quantity>100||!Number.isFinite(l.unit_price)||l.unit_price<=0)||f.get('confirmed')!=='on')redirect('/orders?result=invalid')
 const result=await db.rpc('crm_record_manual_order',{p_id:id,p_lead:lead||null,p_source:source,p_name:name,p_phone:phone,p_address:address,p_community:community||null,p_method:method,p_fee:Number(fee),p_lines:lines,p_confirmed:true})
 const capi=!result.error&&lead?await sendSocialConversion(db,lead,'LeadSubmitted',source):'not_attempted'
 const notice=!result.error&&f.get('notice_consent')==='on'?await sendOrderNotice(db,id,'confirmed',true):'not_enabled'
 revalidatePath('/orders');revalidatePath('/dashboard');revalidatePath('/leads');revalidatePath('/inbox')
 redirect('/orders?result='+(result.error?'failed':'created')+'&notice='+encodeURIComponent(notice)+'&capi='+encodeURIComponent(capi))
}
async function advance(f:FormData){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 const id=field(f,'id'),expected=field(f,'expected'),action=field(f,'action'),note=field(f,'note')
 if(!uuid.test(id)||!['packing','dispatched','delivered','verify_bkash','cancel'].includes(action)||note.length>500)redirect('/orders?result=invalid')
 const result=await db.rpc('crm_advance_manual_order',{p_id:id,p_expected:expected,p_action:action,p_note:note,p_attested:f.get('attested')==='on'})
 const orderSource=!result.error&&action==='delivered'?await db.from('crm_manual_orders').select('source').eq('id',id).maybeSingle():{data:null,error:null}
 const capi=orderSource.data?.source?await sendSocialConversion(db,id,'Purchase',orderSource.data.source):'not_attempted'
 const notice=!result.error?await sendOrderNotice(db,id,action):'not_enabled'
 revalidatePath('/orders');revalidatePath('/dashboard');revalidatePath('/inbox')
 redirect('/orders?result='+(result.error?'failed':'updated')+'&notice='+encodeURIComponent(notice)+'&capi='+encodeURIComponent(capi))
}
type Product={product_id:string;name:string;package_size:string;approved_unit_price:number;available_quantity:number;launch_enabled:boolean}
type Order={id:string;source:string;customer_name:string;customer_phone:string;delivery_address:string;payment_method:string;payment_status:string;status:string;subtotal:number;delivery_fee:number;total_amount:number;created_at:string;is_test:boolean;notification_consent_at:string|null;crm_manual_order_items:{product_name:string;quantity:number;unit_price:number}[]}
function notification(o:Order){
 const state:Record<string,string>={confirmed:'আপনার অর্ডারটি নিশ্চিত হয়েছে।',packing:'আপনার অর্ডারটি প্রস্তুত করা হচ্ছে।',dispatched:'আপনার অর্ডারটি ডেলিভারির জন্য পাঠানো হয়েছে।',delivered:'আপনার অর্ডারটি ডেলিভারি হয়েছে। ধন্যবাদ!',cancelled:'আপনার অর্ডারটি বাতিল করা হয়েছে।'}
 return ['2-TAKA-R-BAZAR', 'Order #'+o.id.slice(0,8).toUpperCase(), state[o.status]??o.status, ...o.crm_manual_order_items.map(i=>i.product_name+' × '+i.quantity+' @ '+money(i.unit_price)), 'পণ্যমূল্য: '+money(o.subtotal), 'ডেলিভারি: '+money(o.delivery_fee), 'মোট: '+money(o.total_amount), 'পেমেন্ট: '+(o.payment_method==='cod'?'COD':'bKash')+' · '+(o.payment_status==='verified'?'যাচাই করা হয়েছে':'বাকি')].join('\n')
}
export default async function Orders({searchParams}:{searchParams:Promise<{result?:string;lead?:string;order?:string;notice?:string;capi?:string}>}){
 const {supabase:db}=await requireSuperAdmin(),sp=await searchParams
 const [catalog,areas,leads,orders]=await Promise.all([
 db.rpc('get_public_launch_catalog',{p_product_id:null}),
 db.from('communities').select('id,name').eq('active',true).order('name'),
 db.from('crm_leads').select('id,source,interest,crm_contacts(display_name,supplied_phone)').in('source',['whatsapp','messenger','manual']).eq('is_test',false).neq('stage','lost').order('created_at',{ascending:false}).limit(100),
 db.from('crm_manual_orders').select('id,source,customer_name,customer_phone,delivery_address,payment_method,payment_status,status,subtotal,delivery_fee,total_amount,created_at,is_test,notification_consent_at,crm_manual_order_items(product_name,quantity,unit_price)').order('created_at',{ascending:false}).limit(100)])
 const products=((catalog.data??[]) as Product[]).filter(p=>p.launch_enabled&&Number(p.available_quantity)>0&&Number(p.approved_unit_price)>0)
 const rows=(orders.data??[]) as unknown as Order[]
 const available=!catalog.error&&!areas.error&&!leads.error&&!orders.error
 const selected=leads.data?.find(l=>l.id===sp.lead)
 const joined=selected?.crm_contacts as unknown
 const person=(Array.isArray(joined)?joined[0]:joined) as {display_name?:string;supplied_phone?:string}|null
 const messages:Record<string,string>={created:'Order recorded and inventory reserved.',updated:'Order updated.',invalid:'Check all required fields and confirm customer agreement.',failed:'Order change was rejected. Refresh and verify current stock, price, customer agreement and order state before retrying.'}
 return <AdminShell><div className="grid gap-5">
 <header className="card"><p className="card-title">2TBR · Social sales</p><h1 className="text-3xl font-black">Manual orders &amp; fulfillment</h1><p className="muted mt-2">Record confirmed WhatsApp or Messenger retail orders without asking customers to sign up. These are direct retail sales, not Group Deal or Pool commitments. Payment collection is manual, outside this CRM.</p><div className="mt-3 flex flex-wrap gap-2"><Link className="btn-secondary" href="/leads">Lead pipeline</Link><Link className="btn-secondary" href="/website-orders">Website orders</Link></div></header>
 {sp.result&&messages[sp.result]&&<p role="status" className={['failed','invalid'].includes(sp.result)?'error':'notice'}>{messages[sp.result]}</p>}
 {sp.capi&&sp.capi!=='not_attempted'&&<p role="status" className="notice">Meta conversion: {sp.capi}. Order changes are saved independently.</p>}
 {sp.notice&&sp.notice!=='not_enabled'&&<p role="status" className="notice">{sp.notice==='accepted'?'Order update accepted by Meta; delivery not yet confirmed.':sp.notice==='uncertain'?'Order saved; notice outcome uncertain. Do not resend until reconciled.':'Order saved; automatic notice not sent or not confirmed ('+sp.notice+'). Check the linked conversation and use manual support if appropriate.'}</p>}
 {!available?<p role="alert" className="error">Order storage or catalog is unavailable. No order can be submitted.</p>:<>
 <section className="card"><h2 className="section-title">Record a confirmed customer order</h2><form action={createOrder} className="mt-3 grid gap-3">
 <input type="hidden" name="id" value={randomUUID()}/>
 <label className="grid gap-1">Related lead (optional)<select className="border rounded-md p-2" name="lead" defaultValue={selected?.id??''}><option value="">No linked lead</option>{leads.data?.map(l=><option key={l.id} value={l.id}>{l.source} · {l.interest.slice(0,80)}</option>)}</select></label>
 <label className="grid gap-1">Sales channel<select name="source" className="border rounded-md p-2" defaultValue={selected?.source??'whatsapp'}><option value="whatsapp">WhatsApp</option><option value="messenger">Messenger</option><option value="manual">Manual</option></select></label>
 <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1">Customer name<input className="border rounded-md p-2" name="name" required minLength={2} maxLength={120} defaultValue={person?.display_name??''}/></label><label className="grid gap-1">Mobile number<input className="border rounded-md p-2" name="phone" type="tel" required pattern="01[3-9][0-9]{8}" defaultValue={person?.supplied_phone?.replace(/^\+88/,'')??''}/></label></div>
 <label className="grid gap-1">Community (optional for unrestricted products)<select name="community" className="border rounded-md p-2"><option value="">No community / Direct retail</option>{areas.data?.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><span className="muted text-sm">Leave blank for unrestricted exclusive products. Area-specific offers still require an eligible community.</span></label>
 <label className="grid gap-1">Delivery address<textarea name="address" className="border rounded-md p-2" required minLength={10} maxLength={350}/></label>
 <div className="grid gap-2">{products.map(p=><label className="admin-ops-stat grid gap-1" key={p.product_id}><strong>{p.name} · {p.package_size}</strong><span className="muted">{money(p.approved_unit_price)} · {p.available_quantity} available</span><span>Quantity</span><input type="hidden" name={'price:'+p.product_id} value={p.approved_unit_price}/><input className="border rounded-md p-2" type="number" name={'qty:'+p.product_id} defaultValue={0} min={0} max={Math.min(100,p.available_quantity)} step={1}/></label>)}</div>
 <label className="grid gap-1">Agreed delivery fee (BDT)<input name="fee" type="number" min={0} max={10000} step="0.01" className="border rounded-md p-2" required/></label>
 <label className="grid gap-1">Payment method<select name="method" className="border rounded-md p-2"><option value="cod">Cash on delivery</option><option value="bkash">bKash Send Money — manual verification</option></select></label>
 <p className="muted">Use the owner-approved business receiving account only after checking payment instructions. Never ask customers for a PIN or OTP.</p>
 <label className="flex gap-2 items-start"><input type="checkbox" name="confirmed" required/>Customer agreed to these products, quantities, prices, delivery fee and payment method.</label>
 <label className="flex gap-2 items-start"><input type="checkbox" name="notice_consent"/>Customer explicitly agreed to receive transactional updates in their linked WhatsApp or Messenger conversation. Sends are attempted only within the active service window; no paid templates.</label>
 <button className="btn-primary" type="submit" disabled={!products.length}>Confirm order &amp; reserve stock</button></form></section>
 <section className="card"><h2 className="section-title">Recent social orders</h2><p className="muted">Latest 100 orders. Verified payment does not mean delivered. Do not enter a fictitious payment reference.</p>{!rows.length?<p className="muted mt-3">No social orders yet.</p>:<div className="mt-3 grid gap-3">{rows.map(o=><article id={"order-"+o.id} key={o.id} className="admin-ops-stat"><strong>#{o.id.slice(0,8).toUpperCase()} · {o.customer_name}</strong><p className="muted">{o.is_test?'TEST RECORD · ':''}{o.source} · {o.customer_phone} · {o.delivery_address}</p><p>{o.crm_manual_order_items.map(i=>i.product_name+' × '+i.quantity+' @ '+money(i.unit_price)).join(' · ')}</p><p>Products {money(o.subtotal)} + delivery {money(o.delivery_fee)} = <strong>{money(o.total_amount)}</strong></p><p><strong>{o.status}</strong> · {o.payment_method==='cod'?'COD':'bKash'} · payment {o.payment_status}</p>
 {!o.is_test&&<p className="muted">Automatic updates: {o.notification_consent_at?'Enabled for linked conversation (service window applies)':'Not enabled'}</p>}
 {!o.is_test&&<details className="mt-3"><summary className="font-semibold">Customer order update (manual fallback)</summary><textarea readOnly rows={9} className="border rounded-md p-2 w-full mt-2" value={notification(o)}/><p className="muted">Copy this verified status update into the customer conversation. Opening a chat does not send the message.</p>{o.source==='whatsapp'&&/^01[3-9][0-9]{8}$/.test(o.customer_phone)&&<a className="btn-secondary mt-2" href={'https://wa.me/88'+o.customer_phone+'?text='+encodeURIComponent(notification(o))} target="_blank" rel="noopener noreferrer">Open WhatsApp with update</a>}{o.source==='messenger'&&<a className="btn-secondary mt-2" href="https://business.facebook.com/latest/inbox/all" target="_blank" rel="noopener noreferrer">Open Messenger inbox</a>}</details>}
 {!o.is_test&&!['delivered','cancelled'].includes(o.status)&&<form action={advance} className="grid gap-2 mt-3"><input type="hidden" name="id" value={o.id}/><input type="hidden" name="expected" value={o.status}/><label className="grid gap-1">Action note / actual bKash transaction reference<input className="border rounded-md p-2" name="note" maxLength={500}/></label><label className="flex gap-2 items-start"><input name="attested" type="checkbox"/>I independently checked actual funds received or delivery and COD receipt before confirming.</label><div className="flex flex-wrap gap-2">
 {o.payment_method==='bkash'&&o.payment_status==='pending'&&o.status==='confirmed'&&<button className="btn-secondary" name="action" value="verify_bkash">Verify received bKash transfer</button>}
 {o.status==='confirmed'&&(o.payment_method==='cod'||o.payment_status==='verified')&&<button className="btn-primary" name="action" value="packing">Packing</button>}
 {o.status==='packing'&&<button className="btn-primary" name="action" value="dispatched">Dispatched</button>}
 {o.status==='dispatched'&&<button className="btn-primary" name="action" value="delivered">Confirm delivery / COD collection</button>}
 {['confirmed','packing'].includes(o.status)&&o.payment_status==='pending'&&<button className="btn-secondary" name="action" value="cancel">Cancel and release stock</button>}
 </div></form>}</article>)}</div>}</section></>}
 </div></AdminShell>
}

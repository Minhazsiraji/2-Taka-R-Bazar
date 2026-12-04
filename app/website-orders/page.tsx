import Link from 'next/link'
import {launchOrderState} from '@/lib/launch-order-state.mjs'
import {redirect} from 'next/navigation'
import {revalidatePath} from 'next/cache'
import {AdminShell} from '@/components/admin-shell'
import {CampaignCodFields} from '@/components/campaign-cod-fields'
import {requireSuperAdmin} from '@/lib/auth'
import {sendVerifiedWebsiteNotice} from '@/lib/verified-website-notices'
import {dispatchWebsiteCampaign} from '@/lib/website-campaign-conversions'
export const dynamic='force-dynamic'
export const metadata={title:'2TBR CRM | Website orders'}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const labels:Record<string,string>={awaiting_packing:'Awaiting packing',packing:'Packing',packed:'Packed / ready',dispatched:'Dispatched / ready for pickup',delivered:'Delivered / collected'}
const money=(n:unknown)=>'৳'+Number(n).toLocaleString('en-BD',{maximumFractionDigits:2})
function adjustmentFor(v:unknown){const item=Array.isArray(v)?v[0]:v;return item&&typeof item==="object"?item as {commission:number;note:string}:null}
async function advance(form:FormData){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 const id=String(form.get('id')??''),expected=String(form.get('expected')??''),action=String(form.get('action')??''),note=String(form.get('note')??'').trim()
 if(!uuid.test(id)||!['select_cod','packing','packed','dispatched','delivered'].includes(action)||!Object.hasOwn(labels,expected)||note.length>500||form.get('attested')!=='on')redirect('/website-orders?result=invalid')
 const r=await db.rpc('launch_advance_fulfillment',{p_order:id,p_expected:expected,p_action:action,p_note:note,p_attested:true})
 const notice=r.error?'not_attempted':await sendVerifiedWebsiteNotice(db,'order',id,action==='select_cod'?'cod_selected':action)
 const conversion=r.error?'not_attempted':await dispatchWebsiteCampaign(db,id)
 revalidatePath('/website-orders');revalidatePath('/dashboard')
 redirect('/website-orders?order='+id+'&result='+(r.error?'failed':'updated')+'&notice='+encodeURIComponent(notice)+'&conversion='+encodeURIComponent(conversion))
}
async function review(form:FormData){
 'use server'
 const {supabase:db,user}=await requireSuperAdmin()
 const id=String(form.get('id')??''),action=String(form.get('action')??''),note=String(form.get('note')??'').trim(),raw=String(form.get('fee')??''),fee=Number(raw)
 if(!uuid.test(id)||!['confirm','cancel','verify_payment'].includes(action)||note.length>500||!raw||!Number.isFinite(fee)||fee<0||fee>10000||form.get('attested')!=='on')redirect('/website-orders?result=invalid')
 const {data:o,error}=await db.from('launch_orders').select('id,status,payment_status,customer_id,fulfillment,delivery_fee,campaign_order').eq('id',id).maybeSingle()
 if(error||!o||action==='verify_payment'&&(o.customer_id===user.id||o.payment_status!=='submitted')||action==='confirm'&&(o.campaign_order||o.status!=='requested'||o.fulfillment==='pickup'&&fee!==0)||action==='cancel'&&(o.status==='cancelled'||o.payment_status!=='pending'))redirect('/website-orders?order='+id+'&result=invalid')
 const result=await db.rpc('launch_review_order',{p_order:id,p_decision:action,p_delivery_fee:action==='confirm'?fee:Number(o.delivery_fee??0),p_note:note})
 const notice=result.error?'not_attempted':await sendVerifiedWebsiteNotice(db,'order',id,action==='confirm'?'confirmed':action==='cancel'?'cancelled':'payment_verified')
 revalidatePath('/website-orders');revalidatePath('/dashboard')
 redirect('/website-orders?order='+id+'&result='+(result.error?'failed':'updated')+'&notice='+encodeURIComponent(notice))
}
async function confirmCampaign(form:FormData){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 const id=String(form.get('id')??''),note=String(form.get('note')??'').trim()
 const amounts=['discount','fee','commission'].map(k=>String(form.get(k)??'').trim())
 if(!uuid.test(id)||note.length<3||note.length>500||form.get('attested')!=='on'||amounts.some(v=>!/^\d{1,10}(\.\d{1,2})?$/.test(v)))redirect('/website-orders?result=invalid')
 const [discount,fee,commission]=amounts.map(Number)
 const result=await db.rpc('campaign_confirm_cod',{p_order:id,p_discount:discount,p_delivery:fee,p_commission:commission,p_note:note,p_attested:true})
 const notice=result.error?'not_attempted':await sendVerifiedWebsiteNotice(db,'order',id,'confirmed')
 const conversion=result.error?'not_attempted':await dispatchWebsiteCampaign(db,id)
 revalidatePath('/website-orders');revalidatePath('/dashboard')
 redirect('/website-orders?order='+id+'&result='+(result.error?'failed':'updated')+'&notice='+encodeURIComponent(notice)+'&conversion='+encodeURIComponent(conversion))
}
async function recoverCampaign(form:FormData){
 'use server'
 const {supabase:db}=await requireSuperAdmin()
 const id=String(form.get('id')??'');if(!uuid.test(id))redirect('/website-orders?result=invalid')
 const conversion=await dispatchWebsiteCampaign(db,id)
 redirect('/website-orders?order='+id+'&conversion='+encodeURIComponent(conversion))
}
export default async function WebsiteOrders({searchParams}:{searchParams:Promise<{order?:string;result?:string;archive?:string;notice?:string;conversion?:string}>}){
 const {supabase:db,user}=await requireSuperAdmin(),sp=await searchParams
 const query=db.from('launch_orders').select('id,customer_id,contact_name,contact_phone,address,fulfillment,status,payment_status,payment_reference,payment_method,fulfillment_stage,subtotal,campaign_order,discount_amount,delivery_fee,total_amount,campaign_order_adjustments(commission,note),staff_note,created_at,is_test,launch_order_items(product_name,quantity,unit_price)')
 const {data,error}=await (uuid.test(sp.order??'')?query.eq('id',sp.order!):query.eq('is_test',sp.archive==='test').order('created_at',{ascending:false}).limit(100))
 const focused=data?.length===1&&data[0].campaign_order&&!data[0].is_test&&uuid.test(sp.order??'')?data[0].id:null
 const measurement=focused&&process.env.META_CAMPAIGN_AUTOMATION_ENABLED==='true'?await db.rpc('meta_campaign_order_status',{p_order:focused}):null
 return <AdminShell><div className="grid gap-5">
 <header className="card"><p className="card-title">2TBR · Order management</p><h1 className="text-3xl font-black">Website orders</h1><p className="muted mt-2">Manage actual website/app retail records using the existing order approval and payment safeguards. Deal and Pool quotes remain separate commitments.</p><div className="mt-3 flex flex-wrap gap-2"><Link className="btn-secondary" href="/website-orders">All website orders</Link><Link className="btn-secondary" href="/website-orders?archive=test">Archived test orders</Link><Link className="btn-secondary" href="/orders">WhatsApp &amp; Messenger orders</Link><Link className="btn-secondary" href="/dashboard">Overview</Link></div></header>
 {sp.notice&&sp.notice!=='not_attempted'&&<p role="status" className="notice">{sp.notice==='accepted'?'Transactional chat update accepted by Meta (delivery not yet verified).':sp.notice==='uncertain'?'Order saved; chat send uncertain. Do not resend automatically.':'Order saved; chat update status: '+sp.notice+'. In-app updates remain available.'}</p>}
 {sp.conversion&&sp.conversion!=='disabled'&&<p role="status" className="notice">Meta dispatch: {sp.conversion}</p>}
 {sp.result&&<p role="status" className={sp.result==='updated'?'notice':'error'}>{sp.result==='updated'?'Order updated.': 'Order change not accepted. Check agreement, payment evidence and current order status.'}</p>}
 {error?<p role="alert" className="error">Orders unavailable.</p>:!data?.length?<p className="card">No matching orders.</p>:data.map(o=><article className="card grid gap-3" key={o.id}>
 <h2 className="section-title">{o.is_test?'TEST · ':''}#{o.id.slice(0,8).toUpperCase()} · {o.contact_name}</h2><p className="muted">{o.contact_phone} · {new Date(o.created_at).toLocaleString('en-BD',{timeZone:'Asia/Dhaka'})}</p><p><strong>Delivery method:</strong> {o.fulfillment==='home_delivery'?'Home delivery':o.fulfillment==='pickup'?'Community pickup':o.fulfillment}</p><p className="whitespace-pre-wrap break-words">{o.address}</p><p><strong>{launchOrderState(o)==='completed'?'Completed':launchOrderState(o)==='payment_review'?'Delivered — payment review required':o.status==='confirmed'?labels[o.fulfillment_stage]??'Unknown stage':o.status}</strong> · Payment: {o.payment_method==='cod'?'COD':o.payment_method==='bkash'?'bKash':o.payment_method==='legacy_transfer'?'Historical transfer':'Not selected'} · {o.payment_status}</p>
 <ul>{(o.launch_order_items??[]).map((i,n)=><li key={n}>{i.product_name} × {i.quantity} · {money(i.unit_price)}</li>)}</ul><p>Products {money(Number(o.subtotal)+Number(o.discount_amount??0))}{Number(o.discount_amount)>0&&<> · Discount -{money(o.discount_amount)}</>} · Delivery {o.delivery_fee===null?'Not confirmed':money(o.delivery_fee)} · <strong>{o.campaign_order?(o.status==="requested"?"Product subtotal (COD pending)":"Final COD"):"Total"} {money(o.total_amount)}</strong></p>
 {focused===o.id&&measurement&&<div className="card grid gap-2"><strong>Website advertising measurement</strong>{measurement.error?<p>Measurement status unavailable.</p>:<><p>Permission: {String(measurement.data?.eligibility??'unknown').replaceAll('_',' ')}</p><p>Lead: {String(measurement.data?.Lead??'not claimed')} · Purchase: {String(measurement.data?.Purchase??'not claimed')}</p>{measurement.data?.eligibility==='consented'&&<form action={recoverCampaign}><input type="hidden" name="id" value={o.id}/><button className="btn-secondary">Process unclaimed eligible events</button><p className="muted">Already claimed and uncertain events will not be resent.</p></form>}</>}</div>}{o.campaign_order&&<p className="notice">Campaign order · {o.address.startsWith("[Outside Dhaka City]")?"Outside Dhaka City":o.address.startsWith("[Dhaka City")?"Dhaka City (verify exact boundary)":"Zone needs review"}</p>}{adjustmentFor(o.campaign_order_adjustments)&&<p className="muted">Internal commission: {money(adjustmentFor(o.campaign_order_adjustments)?.commission)} · Agreement: {adjustmentFor(o.campaign_order_adjustments)?.note}</p>}{o.campaign_order&&o.status==="requested"&&!o.is_test&&<form action={confirmCampaign} className="grid gap-2 border-t pt-3"><input type="hidden" name="id" value={o.id}/><CampaignCodFields subtotal={Number(o.subtotal)} city={o.address.startsWith("[Dhaka City")}/></form>}{o.payment_reference&&<p>Submitted transfer reference: {o.payment_reference}</p>}{o.staff_note&&<p>Staff note: {o.staff_note}</p>}
 {!o.is_test&&o.status!=='cancelled'&&o.fulfillment_stage==='awaiting_packing'&&(o.status==='requested'||o.payment_status==='pending'||o.payment_status==='submitted')&&<form action={review} className="grid gap-2"><input type="hidden" name="id" value={o.id}/><label className="grid gap-1">Delivery fee (BDT)<input name="fee" type="number" min={0} max={10000} step="0.01" required defaultValue={o.delivery_fee??0} readOnly={o.status!=='requested'||o.fulfillment==='pickup'} className="border rounded-md p-2"/></label><label className="grid gap-1">Action note<input name="note" maxLength={500} className="border rounded-md p-2"/></label><label className="flex gap-2 items-start"><input type="checkbox" name="attested" required/>I checked the customer agreement or independently verified the actual transfer before this action.</label><div className="flex flex-wrap gap-2">{!o.campaign_order&&o.status==='requested'&&<button className="btn-primary" name="action" value="confirm">Approve order</button>}{o.payment_status==='pending'&&o.fulfillment_stage==='awaiting_packing'&&<button className="btn-secondary" name="action" value="cancel">Cancel &amp; release stock</button>}{o.status==='confirmed'&&o.payment_status==='submitted'&&o.customer_id!==user.id&&<button className="btn-primary" name="action" value="verify_payment">Verify actual transfer</button>}</div></form>}
 {!o.is_test&&o.status==='confirmed'&&o.fulfillment_stage!=='delivered'&&<form action={advance} className="grid gap-2 border-t pt-3"><input type="hidden" name="id" value={o.id}/><input type="hidden" name="expected" value={o.fulfillment_stage}/><label className="grid gap-1">Fulfillment note (required for final delivery)<input name="note" maxLength={500} className="border rounded-md p-2" required={o.fulfillment_stage==='dispatched'}/></label><label className="flex items-start gap-2"><input name="attested" type="checkbox" required/>I confirm the actual action; for COD completion I verified receipt of the full agreed amount and actual handover.</label><div className="flex flex-wrap gap-2">
 {o.fulfillment_stage==='awaiting_packing'&&!o.payment_method&&o.payment_status==='pending'&&<button className="btn-primary" name="action" value="select_cod">Confirm agreed COD</button>}
 {o.fulfillment_stage==='awaiting_packing'&&(o.payment_method==='cod'||o.payment_status==='verified')&&<button className="btn-primary" name="action" value="packing">Start packing</button>}
 {o.fulfillment_stage==='packing'&&<button className="btn-primary" name="action" value="packed">Mark packed</button>}
 {o.fulfillment_stage==='packed'&&<button className="btn-primary" name="action" value="dispatched">{o.fulfillment==='pickup'?'Ready for pickup':'Dispatch'}</button>}
 {o.fulfillment_stage==='dispatched'&&<button className="btn-primary" name="action" value="delivered">Confirm {o.fulfillment==='pickup'?'collection':'delivery'} &amp; payment</button>}
 </div></form>}{launchOrderState(o)==='completed'&&<p className="notice">Completed — payment verified and fulfillment locked.</p>}{launchOrderState(o)==='payment_review'&&<p role="alert" className="error">Delivered — payment is not verified. Review the source evidence; do not repeat delivery.</p>}</article>)}
 </div></AdminShell>
}

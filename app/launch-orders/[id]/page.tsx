import Link from 'next/link'
import {launchOrderState} from '@/lib/launch-order-state.mjs'
import {notFound,redirect} from 'next/navigation'
import {createClient} from '@/lib/supabase/server'
import {CommerceFrame} from '@/components/commerce-frame'
import {CampaignFrame} from '@/components/campaign-frame'
import {getCustomerLanguage} from '@/lib/customer-language'
import {ClearLaunchCart} from '@/components/clear-launch-cart'
import {MetaOrderConversions} from '@/components/meta-order-conversions'
import {submitLaunchPayment,selectLaunchCod} from '@/app/actions/launch-orders'
export const dynamic='force-dynamic'
type Payee={id:string;method:string;account_name:string;account_number:string;bank_name:string|null;branch_name:string|null}
export default async function LaunchOrderPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{placed?:string;error?:string}>}){
 const [{id},query]=await Promise.all([params,searchParams]);if(!/^[0-9a-f-]{36}$/i.test(id))notFound()
 const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)redirect('/login?next='+encodeURIComponent('/launch-orders/'+id))
 const {data:order}=await db.from('launch_orders').select('id,status,subtotal,discount_amount,campaign_order,is_test,delivery_fee,total_amount,payment_status,payment_method,fulfillment_stage,fulfillment,payment_reference,staff_note,address,contact_name').eq('id',id).eq('customer_id',user.id).maybeSingle()
 if(!order)notFound()
 const [{data:items},{data:payees},{data:legacyFlag}]=await Promise.all([db.from('launch_order_items').select('product_name,package_size,quantity,unit_price').eq('order_id',id),db.rpc('launch_payment_options',{p_order:id}),db.rpc('launch_order_has_unsettled_shared_item',{p_order:id})])
 const legacyShared=legacyFlag===true
 const state=launchOrderState(order)
 const progress=['requested','awaiting_packing','packing','packed','dispatched','completed']
 const active=progress.indexOf(state)
 const stages:Record<string,string>={awaiting_packing:'Approved / অনুমোদিত',packing:'Packing / প্যাকিং চলছে',packed:'Packed / প্যাকিং সম্পন্ন',dispatched:order.fulfillment==='pickup'?'Ready for pickup / সংগ্রহের জন্য প্রস্তুত':'Dispatched / ডেলিভারির জন্য পাঠানো হয়েছে',delivered:'Completed / সম্পন্ন'}
 const options=(payees??[]) as Payee[];const cash=(v:number)=>'৳'+Number(v).toLocaleString('en-BD')
 const content=<>
 {query.placed==='1'&&<ClearLaunchCart orderId={id}/>}
 {!order.campaign_order&&!order.is_test&&<MetaOrderConversions orderIds={[id]}/>}{order.is_test&&<p role="status" className="mb-3 rounded-xl border p-3">Test order — not eligible for confirmation, payment or delivery.</p>}
 <section className="glass-panel rounded-3xl border border-white/80 p-5"><h2 className="text-xl font-black">{legacyShared?'Preliminary request #':'Order #'}{id.slice(0,8).toUpperCase()}</h2>
 {legacyShared&&<p role="alert" className="mt-2 font-semibold">This request was created before your community's final tier price and delivery fee were confirmed. It is NOT an approved or payable order. Do not send payment. A separate final quote and your acceptance are required. / এটি চূড়ান্ত অর্ডার নয়। এখন পেমেন্ট করবেন না।</p>}
 <p className="mt-2">{legacyShared?'Awaiting final quote and customer consent / চূড়ান্ত মূল্য ও সম্মতির অপেক্ষায়':state==='test'?'Test order':state==='requested'?'Awaiting manual approval / অনুমোদনের অপেক্ষায়':state==='payment_review'?'Delivered — payment verification pending / পেমেন্ট যাচাইয়ের অপেক্ষায়':state==='cancelled'?'Cancelled / বাতিল':state==='unknown'?'Status unavailable / অবস্থা জানা যায়নি':stages[order.fulfillment_stage]??'Status unavailable'}</p>
 {!legacyShared&&!order.is_test&&active>=0&&<ol aria-label="Order progress" className="my-4 grid gap-1 text-sm">{['Order received / অর্ডার পাওয়া গেছে','Confirmed / নিশ্চিত','Packing / প্যাকিং চলছে','Packed / প্রস্তুত','Dispatched or ready / পাঠানো হয়েছে বা সংগ্রহের জন্য প্রস্তুত','Completed / সম্পন্ন'].map((label,i)=><li key={label} aria-current={i===active?'step':undefined} className={i<=active?'font-semibold':'opacity-60'}>{i<active?'✓ ':i===active?'● ':'○ '}{label}</li>)}</ol>}
 <ul className="my-4 space-y-2">{(items??[]).map((i,n)=><li key={n}>{i.product_name} · {i.package_size} × {i.quantity} — {cash(Number(i.unit_price)*i.quantity)}</li>)}</ul>
 <p>{legacyShared?'Estimated products / আনুমানিক পণ্য':'Products / পণ্য'}: {cash(Number(order.subtotal)+Number(order.discount_amount??0))}</p>{Number(order.discount_amount)>0&&<p>Agreed discount / ছাড়: -{cash(order.discount_amount)}</p>}<p>Delivery / ডেলিভারি: {legacyShared?'Not quoted / এখনও নির্ধারিত নয়':order.delivery_fee===null?'To be confirmed / নিশ্চিত করা হবে':cash(order.delivery_fee)}</p><p className="mt-3 text-xl font-black">{legacyShared?'Not payable — estimated products / এখন পেমেন্ট নয়':order.delivery_fee===null?'Subtotal / পণ্যের মোট':order.campaign_order?'Final COD / চূড়ান্ত মূল্য':'Total / সর্বমোট'}: {cash(order.total_amount)}</p><p className="mt-3">{order.contact_name} · {order.address}</p>{order.staff_note&&<p className="mt-3">{order.staff_note}</p>}</section>
 {!legacyShared&&order.status==='confirmed'&&!order.payment_method&&order.payment_status==='pending'&&<section className="glass-panel mt-5 rounded-3xl border border-white/80 p-5"><h2 className="text-xl font-black">Cash on delivery / ক্যাশ অন ডেলিভারি</h2><form action={selectLaunchCod} className="grid gap-3 mt-3"><input type="hidden" name="order_id" value={id}/><label className="flex gap-2"><input type="checkbox" name="confirmed" required/>I agree to the confirmed total and will pay when receiving the order. / মোট টাকা পণ্য গ্রহণের সময় পরিশোধ করব।</label><button className="btn-primary" type="submit">Confirm COD / ক্যাশ অন ডেলিভারি নিশ্চিত করুন</button></form></section>}
 {order.payment_method==='cod'&&<p className="mt-4" role="status">Cash on delivery / ক্যাশ অন ডেলিভারি · {order.payment_status==='verified'?'Collected / আদায় হয়েছে':'Pay on receipt / গ্রহণের সময় পরিশোধ করুন'}</p>}
 {!legacyShared&&order.status==='confirmed'&&order.fulfillment_stage==='awaiting_packing'&&order.payment_method!=='cod'&&order.payment_status==='pending'&&<section className="glass-panel mt-5 rounded-3xl border border-white/80 p-5"><h2 className="text-xl font-black">bKash Send Money / বিকাশ সেন্ড মানি</h2>
 {options.length===0?<p className="mt-3">Payment instructions are temporarily unavailable. Please contact support.</p>:<><div className="my-4 grid gap-4">{options.map(p=><div className="glass-subpanel rounded-2xl border p-4" key={p.id}><b>{p.method==='bkash'?'bKash Send Money':p.bank_name}</b><p>{p.account_name}</p><p className="text-lg font-bold">{p.account_number}</p>{p.branch_name&&<p>{p.branch_name}</p>}</div>)}</div><form action={submitLaunchPayment} className="grid gap-3"><input type="hidden" name="order_id" value={id}/><label className="grid gap-1">Receiving account / প্রাপক<select className="input" name="recipient_id" required>{options.map(p=><option key={p.id} value={p.id}>{p.method==='bkash'?'bKash':p.bank_name} · {p.account_number}</option>)}</select></label><label className="grid gap-1">Transaction ID / লেনদেন নম্বর<input className="input" name="reference" required minLength={6} maxLength={80}/></label><button className="btn-primary" type="submit">Submit payment reference / পেমেন্ট তথ্য পাঠান</button></form></>}
 <p className="mt-3 text-sm">{order.payment_status==='submitted'?'Reference submitted. Staff will verify the transfer. / পেমেন্ট যাচাইয়ের অপেক্ষায়।':'Payment is verified manually after transfer. / টাকা পাঠানোর পর ম্যানুয়ালি যাচাই হবে।'}</p></section>}
 {order.payment_status==='submitted'&&<p className="mt-5" role="status">Reference submitted. Awaiting staff verification. / পেমেন্ট যাচাইয়ের অপেক্ষায়।</p>}
 {order.payment_status==='verified'&&<p className="mt-5" role="status">Payment verified / পেমেন্ট যাচাই হয়েছে।</p>}
 {!order.is_test&&<p className="mt-4 text-sm">Order updates are saved in your account. <Link href="/notifications" className="font-semibold underline">View notifications or enable optional device alerts / নোটিফিকেশন দেখুন</Link>.</p>}
 <Link href={order.campaign_order?"/account/orders?campaign=1":"/account/orders"} className="btn-secondary mt-5 inline-block">My orders / আমার অর্ডার</Link>
 </>;return order.campaign_order?<CampaignFrame {...await getCustomerLanguage()} messengerUrl={process.env.CAMPAIGN_MESSENGER_URL}><section className="mx-auto max-w-3xl px-4 py-6"><h1 className="mb-4 text-2xl font-black">Your order / আপনার অর্ডার</h1>{query.error&&<p role="alert">{query.error}</p>}{content}<a href="/shop" className="btn-primary mt-5 inline-block">Continue shopping</a></section></CampaignFrame>:<CommerceFrame launch title="Your order / আপনার অর্ডার" error={query.error}>{content}</CommerceFrame>
}

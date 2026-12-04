'use server'
import {redirect} from 'next/navigation'
import {facebookBrowserCookie,facebookClickCookie,marketingConsentCookie} from '@/lib/website-measurement'
import {cookies,headers} from 'next/headers'
import {dispatchCampaignEvent,campaignMeasurementConfigured} from '@/lib/campaign-meta-dispatch'
import {revalidatePath} from 'next/cache'
import {createClient} from '@/lib/supabase/server'
import {requireAdmin} from '@/lib/auth'
import {formatCampaignAddress} from '@/lib/campaign-address.mjs'
import {validCampaignName,validCampaignPhone} from '@/lib/campaign-contact.mjs'
import {sendVerifiedWebsiteNotice} from '@/lib/verified-website-notices'
const value=(fd:FormData,k:string)=>String(fd.get(k)??'').trim()
export async function submitLaunchOrder(fd:FormData){
 const db=await createClient();let {data:{user}}=await db.auth.getUser()
 const campaign=value(fd,'campaign')==='1';const back=campaign?'/checkout?campaign=1&error=':'/checkout?error=';if(!user&&(!campaign||process.env.CAMPAIGN_GUEST_CHECKOUT_ENABLED!=='true'))redirect(campaign?'/login?next=%2Fcheckout%3Fcampaign%3D1':'/login?next=%2Fcheckout')
 const guestCheckoutKey=process.env.CAMPAIGN_GUEST_CHECKOUT_KEY??''
 if(campaign&&(!user||user.is_anonymous)&&(process.env.CAMPAIGN_GUEST_CHECKOUT_ENABLED!=='true'||!/^[a-f0-9]{64}$/.test(guestCheckoutKey)))redirect(back+'Guest+checkout+is+temporarily+unavailable.+Please+try+again+or+contact+support')
 if(campaign&&(!validCampaignName(value(fd,'contact_name'))||!validCampaignPhone(value(fd,'contact_phone'))))redirect(back+'Enter+a+name+of+at+least+4+characters+and+valid+11-digit+Bangladesh+mobile+number');let items:unknown=[];try{items=JSON.parse(value(fd,'items'))}catch{redirect(back+'Invalid+cart')}
 const method=value(fd,'fulfillment')
 let address=value(fd,'address');if(campaign){if(method!=='home_delivery'||!Array.isArray(items)||items.length<1||items.length>6||items.some(i=>!i||i.offer_id))redirect(back+'Invalid+campaign+cart');const formatted=formatCampaignAddress(value(fd,'district'),value(fd,'thana'),address);if(!formatted)redirect(back+'Select+a+valid+district+and+thana+and+enter+your+address');address=formatted}
 if(!user){
  // A guest receives a new isolated session, never an existing account selected by phone.
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if(!campaign||process.env.CAMPAIGN_GUEST_CHECKOUT_ENABLED!=='true'||fd.get('terms')!=='on'||!uuid.test(value(fd,'request_key'))||!Array.isArray(items)||items.some(i=>typeof i?.product_id!=='string'||!uuid.test(i.product_id)||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>100)||new Set(items.map(i=>i.product_id)).size!==items.length)redirect(back+'Check+your+cart+and+accept+the+terms')
  const session=await db.auth.signInAnonymously()
  if(session.error||!session.data.session||!session.data.user?.is_anonymous)redirect(back+'Guest+checkout+is+temporarily+unavailable.+Please+try+again+or+contact+support')
  user=session.data.user
 }
 if(user.is_anonymous&&!campaign)redirect('/checkout?error=Sign+in+with+a+verified+account+for+community+orders')
 if(method==='pickup'){
  const pickupId=value(fd,'pickup_point_id')
  if(!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(pickupId))redirect('/checkout?error=Select+a+pickup+point')
  const [{data:profile},{data:point}]=await Promise.all([
   db.from('profiles').select('community_id').eq('id',user.id).maybeSingle(),
   db.from('pickup_points').select('id,name,address,community_id').eq('id',pickupId).eq('active',true).maybeSingle()
  ])
  if(!profile?.community_id||!point||point.community_id!==profile.community_id)
   redirect('/checkout?error=Choose+a+pickup+point+in+your+community')
  address=('Community pickup: '+point.name+' — '+point.address).slice(0,350)
 }else if(method!=='home_delivery'||address.length<10||address.length>350)redirect('/checkout?error=Enter+a+valid+home+delivery+address')
 const args={p_items:items,p_request_key:value(fd,'request_key'),p_name:value(fd,'contact_name'),p_phone:value(fd,'contact_phone'),p_address:address,p_terms:fd.get('terms')==='on'}
 const {data,error}=campaign
  ?user.is_anonymous
   ?await db.rpc('campaign_guest_submit_order',{...args,p_key:guestCheckoutKey})
   :await db.rpc('campaign_submit_order',args)
  :await db.rpc('launch_submit_order',{...args,p_method:method})
 if(error)redirect(back+encodeURIComponent(error.message))
 if(campaign&&campaignMeasurementConfigured()){
  try{
   const h=await headers(),jar=await cookies(),ip=h.get('cf-connecting-ip'),agent=h.get('user-agent');
   const match=(name:string,pattern:RegExp)=>{const v=jar.get(name)?.value??'';return pattern.test(v)?v:null};
   if(jar.get(marketingConsentCookie)?.value==='allow'&&h.get('host')==='2takarbazar.com'&&ip&&ip.length<=64&&agent&&agent.length<=1024){
    const reg=await db.rpc('meta_campaign_register',{p_order:data,p_ip:ip,p_agent:agent,p_fbp:match('_fbp',facebookBrowserCookie),p_fbc:match('_fbc',facebookClickCookie),p_key:process.env.META_WEBSITE_DISPATCH_KEY});
    if(!reg.error&&reg.data===true)await dispatchCampaignEvent(db,data,'Lead');
   }
  }catch{/* Optional measurement never blocks a genuine order. Failed consent registration means no background send. */}
 }
 revalidatePath('/');revalidatePath('/admin/launch-orders')
 redirect('/launch-orders/'+data+'?placed=1')
}
export async function submitLaunchPayment(fd:FormData){
 const db=await createClient()
 const id=value(fd,'order_id')
 if(!/^[0-9a-f-]{36}$/i.test(id))redirect('/account/orders')
 const {data:{user}}=await db.auth.getUser()
 const {error}=await db.rpc(user?.is_anonymous?'campaign_guest_submit_payment':'launch_submit_payment',{p_order:id,p_recipient:value(fd,'recipient_id'),p_reference:value(fd,'reference')})
 if(error)redirect('/launch-orders/'+id+'?error='+encodeURIComponent(error.message))
 revalidatePath('/launch-orders/'+id);revalidatePath('/admin/launch-orders')
 redirect('/launch-orders/'+id)
}
export async function reviewLaunchOrder(fd:FormData){
 const {supabase,roles}=await requireAdmin()
 const {error}=await supabase.rpc('launch_review_order',{p_order:value(fd,'order_id'),p_decision:value(fd,'decision'),p_delivery_fee:Number(value(fd,'delivery_fee')||0),p_note:value(fd,'note')})
 if(!error&&roles.has('super_admin'))await sendVerifiedWebsiteNotice(supabase,'order',value(fd,'order_id'),value(fd,'decision')==='confirm'?'confirmed':value(fd,'decision')==='cancel'?'cancelled':'payment_verified')
 revalidatePath('/');revalidatePath('/admin/launch-orders');revalidatePath('/account/orders')
 redirect('/admin/launch-orders'+(error?'?error='+encodeURIComponent(error.message):''))
}

export async function revokeCampaignMeasurement(){
 const db=await createClient();let {data:{user}}=await db.auth.getUser();if(!user)redirect('/login?next=%2Fprivacy');
 const {error}=await db.rpc('meta_campaign_revoke');redirect('/privacy?order_measurement='+(error?'failed':'revoked'));
}

export async function selectLaunchCod(fd:FormData){
 const id=value(fd,'order_id');if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||fd.get('confirmed')!=='on')redirect('/account/orders')
 const db=await createClient();const {error}=await db.rpc('launch_customer_select_cod',{p_order:id})
 revalidatePath('/launch-orders/'+id);revalidatePath('/account/orders')
 redirect('/launch-orders/'+id+(error?'?error='+encodeURIComponent('Payment choice not accepted. Refresh the order and contact support if needed.') :''))
}

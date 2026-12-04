import 'server-only'
import type {createClient} from '@/lib/supabase/server'
import {facebookBrowserCookie,facebookClickCookie} from '@/lib/website-measurement'
type Db=Awaited<ReturnType<typeof createClient>>
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function campaignMeasurementConfigured(){
 const dataset=process.env.META_DATASET_ID??''
 return process.env.META_CAMPAIGN_AUTOMATION_ENABLED==='true'&&process.env.META_CAPI_ENABLED==='true'&&Boolean(process.env.META_CAPI_ACCESS_TOKEN)&&/^[a-f0-9]{64}$/.test(process.env.META_WEBSITE_DISPATCH_KEY??'')&&/^\d{5,30}$/.test(dataset)&&dataset===process.env.NEXT_PUBLIC_META_PIXEL_ID
}
export async function dispatchCampaignEvent(db:Db,id:string,event:'Lead'|'Purchase'){
 if(!campaignMeasurementConfigured()||!uuid.test(id))return 'disabled'
 try{
  const claim=await db.rpc('meta_campaign_claim_order',{p_order:id,p_event:event,p_key:process.env.META_WEBSITE_DISPATCH_KEY})
  if(claim.error)return 'claim_error'
  const c=claim.data
  if(!c)return 'ineligible_or_claimed'
  if(!uuid.test(c.event_id??''))return 'claim_error'
  let state:'accepted'|'rejected'|'uncertain'|'cancelled'='uncertain'
  const finish=async()=>{const r=await db.rpc('meta_campaign_finish',{p_event_id:c.event_id,p_state:state,p_key:process.env.META_WEBSITE_DISPATCH_KEY});return r.error||r.data!==true?'uncertain':state}
  if(c.event_name!==event||!Number.isInteger(c.event_time)||c.event_time<Math.floor(Date.now()/1000)-604800||c.event_time>Math.floor(Date.now()/1000)||!Array.isArray(c.content_ids)||c.content_ids.length<1||c.content_ids.length>6||!c.content_ids.every((v:unknown)=>typeof v==='string'&&uuid.test(v))||!c.user_data?.client_user_agent||!c.user_data?.client_ip_address||(event==='Purchase'&&(!Number.isFinite(Number(c.value))||Number(c.value)<=0))){state='cancelled';return finish()}
  const permission=await db.rpc('meta_campaign_permitted',{p_event_id:c.event_id,p_key:process.env.META_WEBSITE_DISPATCH_KEY})
  if(permission.error)return finish()
  if(permission.data!==true){state='cancelled';return finish()}
  const custom_data:Record<string,unknown>={content_type:'product',content_ids:c.content_ids}
  if(event==='Purchase'){custom_data.currency='BDT';custom_data.value=Number(c.value)}
  const user_data:Record<string,string>={client_ip_address:c.user_data.client_ip_address,client_user_agent:c.user_data.client_user_agent}
  for(const [key,pattern] of [['fbp',facebookBrowserCookie],['fbc',facebookClickCookie]] as const){
   const value=c.user_data[key]
   if(typeof value==='string'&&pattern.test(value))user_data[key]=value
  }
  try{
   const r=await fetch('https://graph.facebook.com/v27.0/'+process.env.META_DATASET_ID+'/events',{method:'POST',headers:{Authorization:'Bearer '+process.env.META_CAPI_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({data:[{event_name:event,event_id:c.event_id,event_time:c.event_time,action_source:'website',event_source_url:'https://2takarbazar.com/shop',user_data,custom_data}]}),signal:AbortSignal.timeout(5000)})
   const receipt=await r.json().catch(()=>null)
   if(r.ok&&receipt?.events_received===1)state='accepted'
   else if(r.status>=400&&r.status<500&&r.status!==408&&r.status!==429&&receipt?.error)state='rejected'
  }catch{/* Do not blindly retry an uncertain submission. */}
  return finish()
 }catch{return 'uncertain'}
}

import {NextResponse} from 'next/server'
import {createClient} from '@/lib/supabase/server'
export const dynamic='force-dynamic'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const cookie=(s:string,k:string)=>s.split(';').map(x=>x.trim()).find(x=>x.startsWith(k+'='))?.slice(k.length+1)??''
const response=(status:number)=>new NextResponse(null,{status,headers:{'Cache-Control':'no-store'}})
export async function POST(req:Request){
 const dataset=process.env.META_DATASET_ID??'',token=process.env.META_CAPI_ACCESS_TOKEN??''
 if(process.env.META_CAPI_ENABLED!=='true'||!token||!/^\d{5,30}$/.test(dataset)||dataset!==process.env.NEXT_PUBLIC_META_PIXEL_ID)return response(503)
 if(new URL(req.url).hostname!=='2takarbazar.com'||req.headers.get('origin')!=='https://2takarbazar.com'||req.headers.get('sec-fetch-site')!=='same-origin')return response(403)
 const cookies=req.headers.get('cookie')??''
 if(cookie(cookies,'2tbr-marketing-consent-v1')!=='allow')return response(403)
 const ip=req.headers.get('cf-connecting-ip')??'',agent=req.headers.get('user-agent')??''
 if(!ip||ip.length>64||!agent||agent.length>1024)return response(400)
 if(Number(req.headers.get('content-length')??0)>512)return response(413)
 try{
  const raw=await req.text();if(raw.length>512)return response(413)
  const b=JSON.parse(raw)
  if(!uuid.test(b.orderId??'')||Object.keys(b).length!==1)return response(400)
  const db=await createClient();const {data:{user},error}=await db.auth.getUser()
  if(error||!user||user.is_anonymous)return response(401)
  const user_data:Record<string,string>={client_ip_address:ip,client_user_agent:agent}
  for(const name of ['_fbp','_fbc']){const v=cookie(cookies,name);if(/^fb\.1\.\d{10,16}\.[A-Za-z0-9._-]{1,200}$/.test(v))user_data[name.slice(1)]=v}
  let failed=false
  for(const event of ['Lead','Purchase'] as const){
   const {data:c,error:claimError}=await db.rpc('meta_claim_order_event',{p_order:b.orderId,p_event:event})
   if(claimError){failed=true;continue}
   if(!c)continue
   if(!uuid.test(c.event_id)||!Number.isInteger(c.event_time)||!Array.isArray(c.content_ids)||!c.content_ids.every((x:unknown)=>typeof x==='string'&&uuid.test(x))){failed=true;continue}
   const custom_data:Record<string,unknown>={content_type:'product',content_ids:c.content_ids}
   if(event==='Purchase'){if(!Number.isFinite(Number(c.value))||Number(c.value)<=0){failed=true;continue}custom_data.currency='BDT';custom_data.value=Number(c.value)}
   try{
    const r=await fetch('https://graph.facebook.com/v27.0/'+dataset+'/events',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({data:[{event_name:event,event_id:c.event_id,event_time:c.event_time,action_source:'website',event_source_url:'https://2takarbazar.com/account/orders',user_data,custom_data}]}),signal:AbortSignal.timeout(5000)})
    const receipt=await r.json().catch(()=>null)
    if(!r.ok||receipt?.events_received!==1){failed=true;console.warn('Meta conversion submission not confirmed',event)}
   }catch{failed=true;console.warn('Meta conversion submission uncertain',event)}
  }
  return response(failed?502:204)
 }catch{return response(503)}
}

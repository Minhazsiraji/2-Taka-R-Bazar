import {NextResponse} from 'next/server'
import {createClient} from '@supabase/supabase-js'
export const dynamic='force-dynamic'
const allowed=new Set(['PageView','ViewContent','AddToCart','InitiateCheckout'])
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const pathAllowed=(p:string)=>p==='/'||p==='/products'||p==='/shop'||p==='/cart'||p==='/checkout'||/^\/(products|vendor-products|preview-live\/product|shop\/item|shop)\/[0-9a-f-]{36}$/i.test(p)
const response=(status:number)=>new NextResponse(null,{status,headers:{'Cache-Control':'no-store'}})
const seen=new Map<string,{count:number;until:number}>()
function limited(key:string){const now=Date.now();if(seen.size>=5000){for(const [k,v] of seen){if(v.until<now)seen.delete(k)}if(seen.size>=5000)return true}const old=seen.get(key);if(!old||old.until<now){seen.set(key,{count:1,until:now+60000});return false}return ++old.count>30}
export async function POST(req:Request){
 // No event transmission unless explicitly configured; production only. No Purchase or Lead accepted from browsers.
 const dataset=process.env.META_DATASET_ID??'',token=process.env.META_CAPI_ACCESS_TOKEN??'',pixel=process.env.NEXT_PUBLIC_META_PIXEL_ID??''
 if(process.env.META_CAPI_ENABLED!=='true'||!token||!/^\d{5,30}$/.test(dataset)||dataset!==pixel)return response(503)
 if(new URL(req.url).hostname!=='2takarbazar.com'||req.headers.get('origin')!=='https://2takarbazar.com'||(req.headers.has('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin'))return response(403)
 const cookies=req.headers.get('cookie')??''
 const current=cookies.split(';').map(c=>c.trim()).find(c=>c.startsWith('2tbr-marketing-consent-v2='))
 if(current?current!=='2tbr-marketing-consent-v2=allow':!/(?:^|;\s*)2tbr-marketing-consent-v1=allow(?:;|$)/.test(cookies))return response(403)
 const ip=req.headers.get('cf-connecting-ip')??'',agent=req.headers.get('user-agent')??''
 if(!ip||ip.length>64||!agent||agent.length>1024||limited(ip))return response(429)
 if(Number(req.headers.get('content-length')??0)>4096)return response(413)
 try{
 const raw=await req.text();if(raw.length>4096)return response(413)
 const b=JSON.parse(raw)
 if(!allowed.has(b.event)||!uuid.test(b.eventID??'')||typeof b.path!=='string'||!pathAllowed(b.path))return response(400)
 if(b.event==='ViewContent'&&!/^\/(products|vendor-products|preview-live\/product|shop\/item|shop)\/[0-9a-f-]{36}$/i.test(b.path))return response(400)
 if(b.event==='InitiateCheckout'&&b.path!=='/checkout')return response(400)
 const user_data:Record<string,string>={client_ip_address:ip,client_user_agent:agent}
 for(const name of ['_fbp','_fbc']){const match=(req.headers.get('cookie')??'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));const value=match?.slice(name.length+1);if(value&&/^fb\.1\.\d{10,16}\.[A-Za-z0-9._-]{1,200}$/.test(value))user_data[name.slice(1)]=value}
 const custom_data:Record<string,unknown>={}
 if(b.event==='ViewContent'){custom_data.content_ids=[b.path.split('/').at(-1)];custom_data.content_type='product'}
 if(['AddToCart','InitiateCheckout'].includes(b.event)&&Array.isArray(b.params?.content_ids)&&b.params.content_ids.length<=20&&b.params.content_ids.every((x:unknown)=>typeof x==='string'&&uuid.test(x))){custom_data.content_ids=b.params.content_ids;custom_data.content_type='product'}
 if(['AddToCart','InitiateCheckout'].includes(b.event)&&Number.isInteger(b.params?.num_items)&&b.params.num_items>0&&b.params.num_items<=2000)custom_data.num_items=b.params.num_items
 const dispatchKey=process.env.META_WEBSITE_DISPATCH_KEY??''
 if(!/^[a-f0-9]{64}$/.test(dispatchKey))return response(503)
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}})
 const claim=await db.rpc('meta_funnel_claim',{p_event_id:b.eventID,p_event_name:b.event,p_key:dispatchKey})
 if(claim.error||claim.data==='denied')return response(503)
 if(claim.data==='duplicate')return response(409)
 if(claim.data!=='claimed')return response(503)
 let state='uncertain'
 try{
 const r=await fetch('https://graph.facebook.com/v27.0/'+dataset+'/events',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({data:[{event_name:b.event,event_id:b.eventID,event_time:Math.floor(Date.now()/1000),action_source:'website',event_source_url:'https://2takarbazar.com'+b.path,user_data,custom_data}]}),signal:AbortSignal.timeout(5000)})
 const receipt=await r.json().catch(()=>null)
 if(r.ok&&receipt?.events_received===1)state='accepted'
 else if(r.status>=400&&r.status<500&&r.status!==408&&r.status!==429&&receipt?.error)state='rejected'
 }catch{/* Preserve uncertain state; no blind retries. */}
 const finish=await db.rpc('meta_funnel_finish',{p_event_id:b.eventID,p_state:state,p_key:dispatchKey})
 return response(finish.error||finish.data!==true?503:state==='accepted'?204:502)
 }catch{return response(503)}
}

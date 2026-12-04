// Disabled unless the dedicated website configuration is explicitly installed.
// This endpoint is for a trusted scheduler only, never a customer browser.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2.117.1";
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const same=(a:string,b:string)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
Deno.serve(async(req)=>{
 if(req.method!=="POST")return json(405,{status:"method"});
 const secret=Deno.env.get("META_WEBSITE_DISPATCH_SECRET")??"",presented=req.headers.get("x-dispatch-secret")??"";
 if(secret.length<32||secret.length>256||!same(secret,presented))return json(401,{status:"unauthorized"});
 const dataset=Deno.env.get("META_WEBSITE_DATASET_ID")??"",pixel=Deno.env.get("META_WEBSITE_PIXEL_ID")??"",token=Deno.env.get("META_WEBSITE_CAPI_TOKEN")??"";
 const url=Deno.env.get("SUPABASE_URL")??"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";
 if(Deno.env.get("META_WEBSITE_AUTOMATION_ENABLED")!=="true"||!/^\d{5,30}$/.test(dataset)||dataset!==pixel||!token||!url||!key)return json(503,{status:"disabled"});
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const counts={accepted:0,rejected:0,uncertain:0,cancelled:0};
 for(let i=0;i<5;i++){
  const claim=await db.rpc("meta_campaign_claim");
  if(claim.error)return json(503,{status:"claim_error",...counts});
  const c=claim.data;if(!c)break;
  if(!uuid.test(c.event_id??""))return json(503,{status:"invalid_claim",...counts});
  let state:"accepted"|"rejected"|"uncertain"|"cancelled"="uncertain";
  const finish=async()=>{const r=await db.rpc("meta_campaign_finish",{p_event_id:c.event_id,p_state:state});return !r.error&&r.data===true};
  if(!["Lead","Purchase"].includes(c.event_name)||!Number.isInteger(c.event_time)||c.event_time<Math.floor(Date.now()/1000)-604800||c.event_time>Math.floor(Date.now()/1000)||!Array.isArray(c.content_ids)||c.content_ids.length<1||c.content_ids.length>6||!c.content_ids.every((id:unknown)=>typeof id==="string"&&uuid.test(id))||!c.user_data?.client_user_agent||!c.user_data?.client_ip_address||(c.event_name==="Purchase"&&(!Number.isFinite(Number(c.value))||Number(c.value)<=0))){
   state="cancelled";if(!await finish())return json(503,{status:"receipt_error",...counts});counts[state]++;continue;
  }
  const permission=await db.rpc("meta_campaign_permitted",{p_event_id:c.event_id});
  if(permission.error){if(!await finish())return json(503,{status:"receipt_error",...counts});counts.uncertain++;return json(503,{status:"permission_error",...counts})}
  if(permission.data!==true){state="cancelled";if(!await finish())return json(503,{status:"receipt_error",...counts});counts[state]++;continue}
  const custom_data:Record<string,unknown>={content_type:"product",content_ids:c.content_ids};
  if(c.event_name==="Purchase"){custom_data.currency="BDT";custom_data.value=Number(c.value)}
  // No contact phone, address, order note, or payment reference is sent.
  try{
   const r=await fetch("https://graph.facebook.com/v27.0/"+dataset+"/events",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({data:[{event_name:c.event_name,event_id:c.event_id,event_time:c.event_time,action_source:"website",event_source_url:"https://2takarbazar.com/shop",user_data:c.user_data,custom_data}]}),signal:AbortSignal.timeout(5000)});
   const receipt=await r.json().catch(()=>null);
   if(r.ok&&receipt?.events_received===1)state="accepted";
   else if(r.status>=400&&r.status<500&&r.status!==408&&r.status!==429&&receipt?.error)state="rejected";
  }catch{/* Network uncertainty is not retried automatically. */}
  if(!await finish())return json(503,{status:"receipt_error",...counts});
  counts[state]++;
  if(state!=="accepted")break; // Stop on provider rejection or uncertainty; inspect before continuing.
 }
 return json(200,{status:"processed",...counts});
});

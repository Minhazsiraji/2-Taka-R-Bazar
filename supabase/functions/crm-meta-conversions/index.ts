// Owner-authenticated business messaging conversions, not customer chat sends.
const env=(k:string)=>Deno.env.get(k)?.trim()??"";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const numeric=/^[0-9]{5,32}$/;
const out=(status:number,data:unknown)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
type Channel="messenger"|"whatsapp";
async function requestMapping(channel:Channel,initialize=false){
 const asset=channel==="whatsapp"?"28040959395587095":"222348314286085";
 const token=env(channel==="whatsapp"?"CRM_WA_CAPI_ACCESS_TOKEN":"CRM_FB_CAPI_ACCESS_TOKEN")||env(channel==="whatsapp"?"CRM_WA_ACCESS_TOKEN":"CRM_FB_PAGE_ACCESS_TOKEN");
 if(!token)return {state:"missing_token",dataset:null,token:""};
 try{
  const response=await fetch("https://graph.facebook.com/v27.0/"+asset+"/dataset",{method:initialize?"POST":"GET",headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(6000)});
  const b=await response.json().catch(()=>null);
  const id=String(b?.id??b?.dataset_id??(Array.isArray(b?.data)&&b.data.length===1?(b.data[0]?.id??b.data[0]?.dataset_id??b.data[0]):b?.data?.id??b?.data?.dataset_id??"")??"");
  if(!response.ok||!numeric.test(id)||id==="982045901349974")return {state:"mapping_unverified",dataset:null,token:"",code:Number.isInteger(b?.error?.code)?b.error.code:null,http:response.status,shape:b&&typeof b==="object"?Object.keys(b).filter(k=>["id","dataset_id","data","error","success","paging"].includes(k)).join(","):"unknown",count:Array.isArray(b?.data)?b.data.length:null};
  const configured=env(channel==="whatsapp"?"CRM_WA_CAPI_DATASET_ID":"CRM_FB_CAPI_DATASET_ID");
  if(configured&&configured!==id)return {state:"dataset_mismatch",dataset:null,token:""};
  return {state:"mapped",dataset:id,token};
 }catch{return {state:"mapping_unavailable",dataset:null,token:""};}
}
// Check the existing mapping before attempting dataset creation.
async function mapping(channel:Channel,initialize=false){
 const current=await requestMapping(channel);
 if(!initialize||current.state==="mapped")return current;
 // Only create when Meta explicitly confirms an empty dataset list.
 if(current.state!=="mapping_unverified"||current.http!==200||current.count!==0)return current;
 const created=await requestMapping(channel,true);
 const verified=await requestMapping(channel);
 if(verified.state==="mapped"||verified.state==="dataset_mismatch")return verified;
 return created.state==="mapped"?verified:created;
}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return out(405,{status:"method"});
 const url=env("SUPABASE_URL"),key=env("SUPABASE_SERVICE_ROLE_KEY"),auth=req.headers.get("Authorization")??"";
 if(!url||!key||!auth.startsWith("Bearer "))return out(401,{status:"denied"});
 try{
  const user=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:auth},signal:AbortSignal.timeout(5000)});
  if(!user.ok)return out(401,{status:"denied"});
  const actor=(await user.json()).id;if(!uuid.test(actor??""))return out(401,{status:"denied"});
  const role=await fetch(url+"/rest/v1/user_roles?select=role&user_id=eq."+actor+"&role=eq.super_admin",{headers:{apikey:key,Authorization:"Bearer "+key},signal:AbortSignal.timeout(5000)});
  if(!role.ok||!(await role.json()).length)return out(403,{status:"denied"});
  if(Number(req.headers.get("content-length")||0)>1024)return out(413,{status:"too_large"});
  const raw=await req.text();if(raw.length>1024)return out(413,{status:"too_large"});const b=JSON.parse(raw);
  if(b.action==="status"||b.action==="initialize"){
   const channels=await Promise.all((["messenger","whatsapp"] as const).map(async channel=>{const m=await mapping(channel,b.action==="initialize");return {channel,state:m.state,dataset:m.dataset,code:m.code??null,http:m.http??null,shape:m.shape??null,count:m.count??null}}));
   return out(200,{status:"checked",channels});
  }
  if(b.action!=="send"||!uuid.test(b.id??"")||!["LeadSubmitted","Purchase"].includes(b.event)||!["messenger","whatsapp"].includes(b.channel))return out(400,{status:"invalid"});
  const m=await mapping(b.channel);if(m.state!=="mapped"||!m.dataset)return out(200,{status:m.state});
  // Only the server can claim and certify events; the database verifies the authenticated actor.
  const rpc=(name:string,body:unknown)=>fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
  const claim=await rpc("crm_capi_claim_server",{p_actor:actor,p_source:b.id,p_event:b.event,p_channel:b.channel});if(!claim.ok)return out(503,{status:"claim_unavailable"});
  const c=await claim.json();if(c.state!=="claimed")return out(200,{status:c.state});
  if(!uuid.test(c.id)||c.event?.event_id!==c.id)return out(503,{status:"uncertain"});
  let state="uncertain";
  try{
   const sent=await fetch("https://graph.facebook.com/v27.0/"+m.dataset+"/events",{method:"POST",headers:{Authorization:"Bearer "+m.token,"Content-Type":"application/json"},body:JSON.stringify({data:[c.event]}),signal:AbortSignal.timeout(6000)});
   const receipt=await sent.json().catch(()=>null);
   if(sent.ok&&receipt?.events_received===1)state="accepted";
   else if(sent.status>=400&&sent.status<500&&sent.status!==429&&receipt?.error)state="rejected";
  }catch{/* Never retry an uncertain conversion automatically. */}
  const finish=await rpc("crm_capi_finish_server",{p_actor:actor,p_id:c.id,p_state:state}).catch(()=>null);
  return out(200,{status:finish?.ok?state:"uncertain"});
 }catch{return out(503,{status:"unavailable"});}
});

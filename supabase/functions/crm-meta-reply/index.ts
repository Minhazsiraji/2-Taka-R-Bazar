// Owner-initiated text replies only. No campaigns, templates or background sends.
const env=(k:string)=>Deno.env.get(k)||"";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const out=(status:number,data:unknown)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
async function verifyWhatsApp(){
 const token=env("CRM_WA_ACCESS_TOKEN").trim(),account=env("CRM_WA_ACCOUNT_ID"),secret=env("CRM_WA_APP_SECRET");
 let verification="missing_token",code:number|null=null,http:number|null=null;
 try{
 if(token){
 if(account!=="1285058724701694")verification="wrong_account_configuration";
 else if(!secret)verification="app_secret_missing";
 else{
 const debug=await fetch("https://graph.facebook.com/v27.0/debug_token?input_token="+encodeURIComponent(token),{headers:{Authorization:"Bearer 1045346711927869|"+secret},signal:AbortSignal.timeout(5000)});
 const result=await debug.json().catch(()=>null),d=result?.data,e=result?.error??d?.error;
 http=debug.status;code=Number.isInteger(e?.code)?e.code:null;
 if(!debug.ok||d?.is_valid!==true)verification="invalid_token";
 else if(String(d.app_id)!=="1045346711927869")verification="app_mismatch";
 // Meta debug_token returns the app-scoped ID confirmed in the owner token debugger.
 else if(String(d.user_id)!=="122105039877563717")verification="system_user_mismatch";
 else if(!Array.isArray(d.scopes)||!d.scopes.includes("whatsapp_business_messaging")||!d.scopes.includes("whatsapp_business_management"))verification="missing_scope";
 else if([d.expires_at,d.data_access_expires_at].some(x=>Number(x)>0&&Number(x)<=Date.now()/1000))verification="expired";
 else{
 const phone=await fetch("https://graph.facebook.com/v27.0/"+account+"?fields=id,display_phone_number",{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(5000)});
 const p=await phone.json().catch(()=>null);
 http=phone.status;code=Number.isInteger(p?.error?.code)?p.error.code:null;
 verification=!phone.ok?"phone_access_rejected":String(p?.id)===account&&String(p?.display_phone_number??"").replace(/[^0-9]/g,"")==="8801636057402"?"verified":"phone_mismatch";
 }
 }
 }
 }catch{verification="unavailable"}
 console.log(JSON.stringify({event:"crm_whatsapp_token_check",verification,code,http,enabled:env("CRM_REPLY_ENABLED")==="true"}));
 return verification;
}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return out(405,{status:"method"});
 const url=env("SUPABASE_URL"),key=env("SUPABASE_SERVICE_ROLE_KEY"),auth=req.headers.get("Authorization")||"";
 if(!url||!key||!auth.startsWith("Bearer "))return out(401,{status:"denied"});
 const headers={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
 const rpc=(name:string,body:unknown)=>fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 let claimed:string|null=null;
 try{
 const user=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:auth},signal:AbortSignal.timeout(8000)});
 if(!user.ok)return out(401,{status:"denied"});
 const actor=(await user.json()).id;
 if(!uuid.test(actor||""))return out(401,{status:"denied"});
 const role=await fetch(url+"/rest/v1/user_roles?select=role&user_id=eq."+actor+"&role=eq.super_admin",{headers,signal:AbortSignal.timeout(8000)});
 if(!role.ok||!(await role.json()).length)return out(403,{status:"denied"});
 if(Number(req.headers.get("content-length")||0)>8000)return out(413,{status:"too_large"});
 const raw=await req.text();if(raw.length>8000)return out(413,{status:"too_large"});
 const b=JSON.parse(raw);
 const available={whatsapp:!!env("CRM_WA_ACCESS_TOKEN"),messenger:!!env("CRM_FB_PAGE_ACCESS_TOKEN")};
 if(b.action==="status"){
 const token=env("CRM_FB_PAGE_ACCESS_TOKEN").trim(),account=env("CRM_FB_ACCOUNT_ID"),secret=env("CRM_FB_APP_SECRET");
 let verification="missing_token",code:number|null=null,subcode:number|null=null,http:number|null=null;
 if(token){
  verification="unavailable";
  try{
   if(account!=="222348314286085")verification="wrong_account_configuration";
   else if(!secret)verification="app_secret_missing";
   else{
    const debug=await fetch("https://graph.facebook.com/v27.0/debug_token?input_token="+encodeURIComponent(token),{headers:{Authorization:"Bearer 1045346711927869|"+secret},signal:AbortSignal.timeout(5000)});
    http=debug.status;
    const result=await debug.json().catch(()=>null),d=result?.data,e=result?.error??d?.error;
    code=Number.isInteger(e?.code)?e.code:null;subcode=Number.isInteger(e?.error_subcode)?e.error_subcode:null;
    if(!debug.ok)verification="debug_request_rejected";
    else if(d?.is_valid!==true)verification="invalid_token";
    else if(String(d.app_id)!=="1045346711927869"||String(d.type).toUpperCase()!=="PAGE")verification="app_or_type_mismatch";
    else if(String(d.profile_id)!==account)verification="page_mismatch";
    else if(!Array.isArray(d.scopes)||!d.scopes.includes("pages_messaging"))verification="missing_messaging_scope";
    else if(Number(d.data_access_expires_at)>0&&Number(d.data_access_expires_at)<=Date.now()/1000)verification="data_access_expired";
    else verification="verified";
   }
  }catch{verification="unavailable"}
 }
 console.log(JSON.stringify({event:"crm_messenger_token_check",verification,code,subcode,http,enabled:env("CRM_REPLY_ENABLED")==="true"}));
 const waVerification=await verifyWhatsApp();
 if(waVerification==="verified"){
 try{
 const h=await fetch("https://graph.facebook.com/v27.0/28040959395587095?fields=health_status",{headers:{Authorization:"Bearer "+env("CRM_WA_ACCESS_TOKEN").trim()},signal:AbortSignal.timeout(3500)});
 const j=await h.json().catch(()=>null),s=j?.health_status;
 const state=(x:unknown)=>typeof x==="string"&&["AVAILABLE","LIMITED","BLOCKED"].includes(x)?x:"UNKNOWN";
 const entities=Array.isArray(s?.entities)?s.entities.slice(0,10).map((e:Record<string,unknown>)=>({type:typeof e.entity_type==="string"&&/^[A-Z_]{1,40}$/.test(e.entity_type)?e.entity_type:"UNKNOWN",state:state(e.can_send_message),errors:Array.isArray(e.errors)?e.errors.slice(0,10).map(x=>Number.isInteger(x?.error_code)?x.error_code:null):[]})):[];
 console.log(JSON.stringify({event:"crm_wa_health_check",http:h.status,state:state(s?.can_send_message),entities,code:Number.isInteger(j?.error?.code)?j.error.code:null}));
 }catch{console.log(JSON.stringify({event:"crm_wa_health_check",state:"UNAVAILABLE"}))}
 }
 return out(200,{status:"ok",configured:{...available,whatsapp:waVerification==="verified",messenger:verification==="verified"},whatsappVerification:waVerification,messengerVerification:verification,enabled:env("CRM_REPLY_ENABLED")==="true"});
 }
 if(env("CRM_REPLY_ENABLED")!=="true")return out(200,{status:"disabled"});
 if(b.action!=="reply"||!uuid.test(b.id||"")||!uuid.test(b.conversation||"")||typeof b.text!=="string"||b.text.trim().length<1||b.text.trim().length>1000||b.confirmed!==true)return out(400,{status:"invalid"});
 const result=await fetch(url+"/rest/v1/crm_conversations?select=id,state,crm_identities(channel,account_key,external_id)&id=eq."+b.conversation,{headers,signal:AbortSignal.timeout(8000)});
 if(!result.ok)return out(503,{status:"storage"});
 const conv=(await result.json())[0],identity=conv?.crm_identities;
 if(!identity||conv.state!=="open")return out(400,{status:"invalid_conversation"});
 const channel=identity.channel;
 if(channel!=="whatsapp"&&channel!=="messenger")return out(400,{status:"invalid_channel"});
 const account=env(channel==="whatsapp"?"CRM_WA_ACCOUNT_ID":"CRM_FB_ACCOUNT_ID"),token=env(channel==="whatsapp"?"CRM_WA_ACCESS_TOKEN":"CRM_FB_PAGE_ACCESS_TOKEN").trim();
 if(!token||!/^\d{1,64}$/.test(account)||identity.account_key!==account)return out(200,{status:"not_configured"});
 if(channel==="whatsapp"&&await verifyWhatsApp()!=="verified")return out(200,{status:"not_configured"});
 // Numeric IDs only until BSUID outbound contract is verified with the provider.
 if(!/^\d{1,64}$/.test(identity.external_id))return out(200,{status:"unsupported_recipient"});
 const claim=await rpc("crm_claim_reply",{p_id:b.id,p_conversation:b.conversation,p_actor:actor,p_body:b.text.trim(),p_account:account});
 if(!claim.ok)return out(200,{status:"window_or_access"});
 if(await claim.json()!==true)return out(200,{status:"duplicate_or_pending"});
 claimed=b.id;
 const payload=channel==="whatsapp"?{messaging_product:"whatsapp",recipient_type:"individual",to:identity.external_id,type:"text",text:{body:b.text.trim(),preview_url:false}}:{recipient:{id:identity.external_id},messaging_type:"RESPONSE",message:{text:b.text.trim()}};
 const sent=await fetch("https://graph.facebook.com/v27.0/"+account+"/messages",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
 const receipt=await sent.json().catch(()=>null);
 if(!sent.ok){
 const e=receipt?.error;
 console.log(JSON.stringify({event:"crm_meta_send_rejection",channel,request_id:b.id,http:sent.status,code:Number.isInteger(e?.code)?e.code:null,subcode:Number.isInteger(e?.error_subcode)?e.error_subcode:null,trace:typeof e?.fbtrace_id==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(e.fbtrace_id)?e.fbtrace_id:null}));
 }
 const id=channel==="whatsapp"?receipt?.messages?.[0]?.id:receipt?.message_id;
 const state=sent.ok&&typeof id==="string"&&id.length>=1&&id.length<=255?"accepted":sent.status>=400&&sent.status<500&&receipt?.error?"rejected":"uncertain";
 const finished=await rpc("crm_finish_reply",{p_id:b.id,p_state:state,p_message:state==="accepted"?id:null});
 if(!finished.ok)return out(200,{status:"uncertain"});
 return out(200,{status:state});
 }catch{
 if(claimed)await rpc("crm_finish_reply",{p_id:claimed,p_state:"uncertain",p_message:null}).catch(()=>null);
 return out(200,{status:claimed?"uncertain":"unavailable"});
 }
});

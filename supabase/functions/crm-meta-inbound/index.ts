// Meta inbound text only. No outbound sends, order creation or payment operations.
const env=(k:string)=>Deno.env.get(k)||"";
const encoder=new TextEncoder();
const numericId=(v:unknown):v is string=>typeof v==="string"&&/^\d{1,64}$/.test(v);
const scopedId=(v:unknown):v is string=>typeof v==="string"&&/^[A-Z]{2}\.[A-Za-z0-9]{1,128}$/.test(v);
const whatsappSender=(m:Record<string,unknown>)=>numericId(m.from)?m.from:scopedId(m.from_user_id)?m.from_user_id:scopedId(m.from)?m.from:"";
const response=(status:number,body:string)=>new Response(body,{status,headers:{"Cache-Control":"no-store","Content-Type":"text/plain"}});
Deno.serve(async(req)=>{
 try{
 const url=new URL(req.url), channel=url.pathname.split("/").filter(Boolean).at(-1);
 if(channel!=="whatsapp"&&channel!=="messenger")return response(404,"Not found");
 const prefix=channel==="whatsapp"?"CRM_WA_":"CRM_FB_";
 const secret=env(prefix+"APP_SECRET"), token=env(prefix+"VERIFY_TOKEN"), account=env(prefix+"ACCOUNT_ID");
 if(!secret||!token||!account||!/^\d{1,64}$/.test(account))return response(503,"Channel not configured");
 if(req.method==="GET"){
 const challenge=url.searchParams.get("hub.challenge")||"";
 return url.searchParams.get("hub.mode")==="subscribe"&&url.searchParams.get("hub.verify_token")===token&&/^\d{1,100}$/.test(challenge)?response(200,challenge):response(403,"Forbidden");
 }
 if(req.method!=="POST")return response(405,"Method not allowed");
 if(Number(req.headers.get("content-length")||0)>262144)return response(413,"Too large");
 const signature=req.headers.get("x-hub-signature-256")||"";
 if(!/^sha256=[a-f0-9]{64}$/i.test(signature))return response(401,"Invalid signature");
 const reader=req.body?.getReader();if(!reader)return response(400,"Missing body");
 let length=0;const chunks:Uint8Array[]=[];
 while(true){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>262144){await reader.cancel();return response(413,"Too large");}chunks.push(value);}
 const bytes=new Uint8Array(length);let pos=0;for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length;}
 const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 const supplied=Uint8Array.from(signature.slice(7).match(/../g)!,h=>parseInt(h,16));
 if(!await crypto.subtle.verify("HMAC",key,supplied,bytes))return response(401,"Invalid signature");
 const data=JSON.parse(new TextDecoder().decode(bytes));
 const items:{sender:string;id:string;body:string;ms:number;name?:string;phone?:string;waba?:string;click?:string;ad?:string}[]=[];
 const stats={changes:0,matched:0,unmatched:0,inbound:0,text:0,invalid:0,invalidSender:0,invalidMessage:0,invalidBody:0,invalidTime:0,stored:0,replayed:0};
 if(channel==="whatsapp"){
 if(data.object!=="whatsapp_business_account")return response(400,"Wrong object");
 for(const entry of data.entry??[])for(const change of entry.changes??[]){
 const v=change.value;if(change.field!=="messages")continue;
 stats.changes++;if(String(v?.metadata?.phone_number_id)!==account){stats.unmatched++;continue;}stats.matched++;
 for(const m of v.messages??[]){stats.inbound++;if(m.type==="text"&&typeof m.text?.body==="string"){stats.text++;const sender=whatsappSender(m);const contact=(v.contacts??[]).find((x:Record<string,unknown>)=>x.wa_id===sender||x.user_id===sender);const name=typeof contact?.profile?.name==="string"?contact.profile.name.trim().slice(0,120):undefined;const phone=/^8801[3-9][0-9]{8}$/.test(sender)?"+"+sender:undefined;items.push({sender,id:String(m.id),body:m.text.body,ms:Number(m.timestamp)*1000,name,phone,waba:String(entry.id??''),click:m.referral?.source_type==='ad'&&typeof m.referral?.ctwa_clid==='string'?m.referral.ctwa_clid:undefined,ad:typeof m.referral?.source_id==='string'?m.referral.source_id:undefined});}}
 }
 }else{
 if(data.object!=="page")return response(400,"Wrong object");
 for(const entry of data.entry??[]){if(String(entry.id)!==account)continue;for(const m of entry.messaging??[]){if(String(m.recipient?.id)!==account||m.message?.is_echo||typeof m.message?.text!=="string")continue;items.push({sender:String(m.sender?.id),id:String(m.message.mid),body:m.message.text,ms:Number(m.timestamp)});}}
 }
 if(items.length>100)return response(413,"Too many messages");
 const db=env("SUPABASE_URL"),keyServer=env("SUPABASE_SERVICE_ROLE_KEY");
 if(!db||!keyServer)return response(503,"Storage unavailable");
 for(const item of items){
 const validSender=numericId(item.sender)||(channel==="whatsapp"&&scopedId(item.sender));
 const validMessage=!!item.id&&item.id!=="undefined"&&item.id!=="null"&&item.id.length<=255;
 const validBody=!!item.body.trim()&&item.body.length<=16000;
 const validTime=Number.isFinite(item.ms)&&item.ms>=0&&item.ms<=8640000000000000;
 if(!validSender||!validMessage||!validBody||!validTime){stats.invalid++;if(!validSender)stats.invalidSender++;if(!validMessage)stats.invalidMessage++;if(!validBody)stats.invalidBody++;if(!validTime)stats.invalidTime++;continue;}
 if(channel==="messenger"&&env("CRM_FB_PAGE_ACCESS_TOKEN")){
 try{const profile=await fetch("https://graph.facebook.com/v27.0/"+item.sender+"?fields=first_name,last_name",{headers:{Authorization:"Bearer "+env("CRM_FB_PAGE_ACCESS_TOKEN")},signal:AbortSignal.timeout(1800)});if(profile.ok){const p=await profile.json();item.name=[p.first_name,p.last_name].filter(x=>typeof x==="string").join(" ").trim().slice(0,120)||undefined;}}catch{/* Profile lookup is optional; always persist valid message. */}
 }
 const r=await fetch(db+"/rest/v1/rpc/crm_ingest_meta_profile",{method:"POST",headers:{apikey:keyServer,Authorization:"Bearer "+keyServer,"Content-Type":"application/json"},body:JSON.stringify({p_channel:channel,p_account:account,p_sender:item.sender,p_message:item.id,p_body:item.body,p_occurred:new Date(item.ms).toISOString(),p_name:item.name??null,p_phone:item.phone??null})});
 if(!r.ok){if(channel==="whatsapp")console.log(JSON.stringify({event:"crm_wa_diagnostic",stage:"storage_error",status:r.status,...stats}));return response(503,"Storage unavailable");}
 if(channel==="whatsapp"){
 const accepted=await r.json();if(accepted===true)stats.stored++;else if(accepted===false)stats.replayed++;
 if(item.click&&/^[A-Za-z0-9._~-]{1,512}$/.test(item.click)){
 const referral=await fetch(db+"/rest/v1/rpc/crm_capture_capi_referral",{method:"POST",headers:{apikey:keyServer,Authorization:"Bearer "+keyServer,"Content-Type":"application/json"},body:JSON.stringify({p_account:account,p_sender:item.sender,p_message:item.id,p_waba:item.waba,p_click:item.click,p_ad:item.ad??null}),signal:AbortSignal.timeout(4000)}).catch(()=>null);
 if(!referral?.ok)return response(503,"Attribution storage unavailable");
 }
 }
 }
 if(channel==="whatsapp")console.log(JSON.stringify({event:"crm_wa_diagnostic",stage:"complete",...stats}));
 return response(200,"EVENT_RECEIVED");
 }catch{return response(400,"Invalid request");}
});

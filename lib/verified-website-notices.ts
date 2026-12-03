import 'server-only'
import type {createClient} from '@/lib/supabase/server'
type Db=Awaited<ReturnType<typeof createClient>>
export async function sendVerifiedWebsiteNotice(db:Db,source:'order'|'quote',id:string,event:string){
 try{
  const prep=await db.rpc('crm_prepare_website_notice',{p_source_kind:source,p_source_id:id,p_event:event})
  if(prep.error)return 'unavailable'
  const p=prep.data
  if(p?.state!=='prepared')return String(p?.state??'unavailable')
  let state='uncertain'
  try{
   const reply=await db.functions.invoke('crm-meta-reply',{body:{action:'reply',id:p.id,conversation:p.conversation,text:p.text,confirmed:true}})
   if(!reply.error)state=reply.data?.status==='accepted'?'accepted':reply.data?.status==='rejected'?'rejected':reply.data?.status==='uncertain'?'uncertain':'blocked'
  }catch{/* Uncertain provider sends must never be retried automatically. */}
  const finish=await db.rpc('crm_finish_website_notice',{p_id:p.id,p_state:state})
  if(finish.error)return 'uncertain'
  const saved=await db.from('crm_website_notice_attempts').select('state').eq('id',p.id).maybeSingle()
  return saved.error?'uncertain':String(saved.data?.state??'uncertain')
 }catch{return 'unavailable'}
}

import 'server-only'
import type {requireSuperAdmin} from '@/lib/auth'
type Db=Awaited<ReturnType<typeof requireSuperAdmin>>['supabase']
export async function sendSocialConversion(db:Db,id:string,event:'LeadSubmitted'|'Purchase',channel:string){
 if(!['messenger','whatsapp'].includes(channel))return 'not_social'
 try{
  const r=await db.functions.invoke('crm-meta-conversions',{body:{action:'send',id,event,channel}})
  return !r.error&&typeof r.data?.status==='string'?r.data.status:'unavailable'
 }catch{return 'unavailable'}
}

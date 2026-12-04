import 'server-only'
import type {requireSuperAdmin} from '@/lib/auth'
type Db=Awaited<ReturnType<typeof requireSuperAdmin>>['supabase']
export async function dispatchWebsiteCampaign(db:Db,id:string){
 if(process.env.META_CAMPAIGN_AUTOMATION_ENABLED!=='true')return 'disabled'
 try{
  const {data:{session},error}=await db.auth.getSession()
  if(error||!session?.access_token)return 'unavailable'
  const r=await fetch('https://2takarbazar.com/api/meta/campaign-dispatch',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({orderId:id}),signal:AbortSignal.timeout(15000),cache:'no-store',redirect:'error'})
  if(!r.ok)return 'unavailable'
  const b=await r.json()
  const allowed=['accepted','rejected','uncertain','cancelled','ineligible_or_claimed','disabled','claim_error']
  if(!allowed.includes(b.lead)||!allowed.includes(b.purchase))return 'unavailable'
  return 'Lead: '+b.lead+'; Purchase: '+b.purchase
 }catch{return 'unavailable'}
}

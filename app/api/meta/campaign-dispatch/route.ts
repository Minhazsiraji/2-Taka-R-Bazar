import {NextResponse} from 'next/server'
import {createClient as createSupabaseClient} from '@supabase/supabase-js'
import {dispatchCampaignEvent,campaignMeasurementConfigured} from '@/lib/campaign-meta-dispatch'
export const dynamic='force-dynamic'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const respond=(status:number,body:object)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}})
export async function POST(req:Request){
 if(!campaignMeasurementConfigured())return respond(503,{status:'disabled'})
 if(new URL(req.url).hostname!=='2takarbazar.com')return respond(403,{status:'forbidden'})
 const authorization=req.headers.get('authorization')??''
 if(!/^Bearer [A-Za-z0-9._-]{20,8192}$/.test(authorization))return respond(401,{status:'unauthorized'})
 try{
  const db=createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
  const {data:{user},error}=await db.auth.getUser(authorization.slice(7))
  if(error||!user||user.is_anonymous)return respond(401,{status:'unauthorized'})
  const role=await db.from('user_roles').select('role').eq('user_id',user.id).eq('role','super_admin').maybeSingle()
  if(role.error||!role.data)return respond(403,{status:'forbidden'})
  const raw=await req.text();if(raw.length>200)return respond(413,{status:'invalid'})
  const b=JSON.parse(raw)
  if(Object.keys(b).length!==1||!uuid.test(b.orderId??''))return respond(400,{status:'invalid'})
  const lead=await dispatchCampaignEvent(db,b.orderId,'Lead')
  const purchase=await dispatchCampaignEvent(db,b.orderId,'Purchase')
  return respond(200,{lead,purchase})
 }catch{return respond(503,{status:'unavailable'})}
}

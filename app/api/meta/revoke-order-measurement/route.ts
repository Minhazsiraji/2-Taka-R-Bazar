import {NextResponse} from 'next/server'
import {createClient} from '@/lib/supabase/server'
export const dynamic='force-dynamic'
const reply=(status:number)=>new NextResponse(null,{status,headers:{'Cache-Control':'no-store'}})
export async function POST(req:Request){
 if(new URL(req.url).hostname!=='2takarbazar.com'||req.headers.get('origin')!=='https://2takarbazar.com')return reply(403)
 try{
  const db=await createClient()
  const {data:{user},error}=await db.auth.getUser()
  if(!user)return error&&error.name!=='AuthSessionMissingError'?reply(503):reply(204)
  const r=await db.rpc('meta_campaign_revoke')
  return reply(r.error?503:204)
 }catch{return reply(503)}
}

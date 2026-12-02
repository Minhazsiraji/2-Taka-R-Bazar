import 'server-only'
import {createServerClient} from '@supabase/ssr'
import {cookies} from 'next/headers'
export async function createClient(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 if(!url||!key) throw new Error('CRM backend configuration is incomplete')
 const jar=await cookies()
 return createServerClient(url,key,{cookieOptions:{name:'2tbr-crm-auth-token',path:'/',sameSite:'lax',secure:process.env.NODE_ENV==='production'},cookies:{getAll(){return jar.getAll()},setAll(values){try{values.forEach(({name,value,options})=>jar.set(name,value,options))}catch{/* Server Component; proxy refreshes */}}}})
}

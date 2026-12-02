import 'server-only'
import {cache} from 'react'
import {redirect} from 'next/navigation'
import {createClient} from './supabase/server'
export const requireSuperAdmin=cache(async()=>{
 const supabase=await createClient()
 const {data:{user},error}=await supabase.auth.getUser()
 if(error||!user)redirect('/login')
 const role=await supabase.from('user_roles').select('role').eq('user_id',user.id).eq('role','super_admin').maybeSingle()
 if(role.error||!role.data)redirect('/login?denied=1')
 return {supabase,user}
})

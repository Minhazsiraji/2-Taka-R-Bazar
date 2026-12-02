import {redirect} from 'next/navigation'
import {createClient} from '@/lib/supabase/server'
export const dynamic='force-dynamic'
async function login(form:FormData){
 'use server'
 const identifier=String(form.get('identifier')??'').trim(),password=String(form.get('password')??'')
 if(!identifier||identifier.length>254||!password||password.length>256)redirect('/login?error=1')
 const p=identifier.replace(/[\s()-]/g,'')
 const phone=/^01[3-9]\d{8}$/.test(p)?'+88'+p:/^8801[3-9]\d{8}$/.test(p)?'+'+p:/^\+8801[3-9]\d{8}$/.test(p)?p:null
 if(!phone&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier))redirect('/login?error=1')
 const db=await createClient()
 const result=await db.auth.signInWithPassword(phone?{phone,password}:{email:identifier,password})
 if(result.error||!result.data.user)redirect('/login?error=1')
 const role=await db.from('user_roles').select('role').eq('user_id',result.data.user.id).eq('role','super_admin').maybeSingle()
 if(role.error||!role.data){await db.auth.signOut({scope:'local'});redirect('/login?denied=1')}
 redirect('/dashboard')
}
export default async function Login({searchParams}:{searchParams:Promise<{error?:string;denied?:string}>}){
 const q=await searchParams
 const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
 return <main className="login-wrap"><section className="login-card"><div className="brand-mark">2৳</div><p className="eyebrow">2TBR · PRIVATE WORKSPACE</p><h1>Sales, in one place.</h1><p className="muted">Sign in with your existing owner account. Customer signups are not available here.</p>
 {!configured&&<p className="error" role="alert">Backend connection has not been configured.</p>}{(q.error||q.denied)&&<p className="error" role="alert">Sign-in failed or this account is not authorized.</p>}
 <form action={login} className="login-form"><label>Mobile number or email<input name="identifier" autoComplete="username" maxLength={254} required/></label><label>Password<input name="password" type="password" autoComplete="current-password" maxLength={256} required/></label><button className="btn-primary" disabled={!configured}>Sign in securely</button></form><p className="muted">Separate CRM session · Super-admin access only</p></section></main>
}

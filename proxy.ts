import {createServerClient} from '@supabase/ssr'
import {NextResponse,type NextRequest} from 'next/server'
export async function proxy(request:NextRequest){
 let response=NextResponse.next({request})
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 if(url&&key&&request.cookies.getAll().some(c=>c.name.startsWith('2tbr-crm-auth-token'))){
 const client=createServerClient(url,key,{cookieOptions:{name:'2tbr-crm-auth-token',path:'/',sameSite:'lax',secure:process.env.NODE_ENV==='production'},cookies:{getAll:()=>request.cookies.getAll(),setAll(values,headers){values.forEach(({name,value})=>request.cookies.set(name,value));response=NextResponse.next({request});values.forEach(({name,value,options})=>response.cookies.set(name,value,options));Object.entries(headers??{}).forEach(([k,v])=>response.headers.set(k,v))}}})
 await client.auth.getClaims()
 }
 response.headers.set('X-Robots-Tag','noindex, nofollow, noarchive')
 response.headers.set('Cache-Control','private, no-store')
 return response
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico).*)']}

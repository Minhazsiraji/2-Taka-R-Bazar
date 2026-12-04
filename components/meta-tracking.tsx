'use client'
import {useEffect,useRef,useState} from 'react'
import {usePathname} from 'next/navigation'
import {cookieValue, facebookBrowserCookie, facebookClick, marketingConsentCookie as key, productTrackingPath, publicTrackingPath, validEventPath, type FunnelEvent} from '@/lib/website-measurement'
import {trackWebsiteEvent} from '@/lib/website-analytics'
const legacyKey='2tbr-marketing-consent-v1'
const changeEvent='2tbr-marketing-consent-changed'
const id=process.env.NEXT_PUBLIC_META_PIXEL_ID??''
type Choice='allow'|'deny'|null
type Fbq=((...args:unknown[])=>void)&{callMethod?:(...args:unknown[])=>void;queue?:IArguments[];loaded?:boolean;version?:string;push?:Fbq}
type W=Window&{fbq?:Fbq;_fbq?:Fbq;__tbrPixelInitialized?:boolean}
function safeLocation(){return window.location.protocol==='https:'&&window.location.hostname==='2takarbazar.com'&&publicTrackingPath(window.location.pathname)}
// Pixel can see the full URL; server receives only the approved pathname.
function safePixelLocation(){return [...new URLSearchParams(window.location.search)].every(([k,v])=>(['fbclid','utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id'].includes(k)||(['/checkout','/cart'].includes(window.location.pathname)&&k==='campaign'&&v==='1'))&&(k==='fbclid'?facebookClick.test(v):v.length<=200&&/^[A-Za-z0-9_.~+ -]*$/.test(v)))&&!window.location.hash}
function readChoice():Choice{try{const v=cookieValue(document.cookie,key);return v==='allow'||v==='deny'?v:null}catch{return null}}
function consent(){return readChoice()==='allow'}
function install(){
 const w=window as W
 if(w.__tbrPixelInitialized)return true
 if(w.fbq)return false // Do not double-initialize an unrelated integration.
 const f: Fbq=function(...args:unknown[]){if(f.callMethod)f.callMethod.apply(f,args);else f.queue?.push(arguments)}
 f.queue=[];f.push=f;f.loaded=true;f.version='2.0';w.fbq=f;w._fbq=f
 f('consent','grant');f('set','autoConfig',false,id);f('init',id)
 const script=document.createElement('script');script.async=true;script.src='https://connect.facebook.net/en_US/fbevents.js';document.head.appendChild(script);w.__tbrPixelInitialized=true
 return true
}
export function trackMetaBrowser(event:FunnelEvent,params:Record<string,unknown>={}){
 if(typeof window==='undefined'||!/^\d{5,30}$/.test(id)||!consent()||!safeLocation()||!validEventPath(event,window.location.pathname))return
 // Capture only a real consented ad click, never invent a click identifier.
 const click=new URLSearchParams(window.location.search).get('fbclid')
 if(click&&facebookClick.test(click)){
  const previous=cookieValue(document.cookie,'_fbc')
  if(!previous?.endsWith('.'+click))document.cookie='_fbc=fb.1.'+Date.now()+'.'+click+'; Path=/; Max-Age=7776000; SameSite=Lax; Secure'
 }
 // Create a consented first-party browser identifier if the Pixel has not set one yet.
 const existingFbp=cookieValue(document.cookie,'_fbp')
 if(!existingFbp||!facebookBrowserCookie.test(existingFbp)){
  const random=crypto.getRandomValues(new Uint32Array(1))[0]
  document.cookie='_fbp=fb.1.'+Date.now()+'.'+random+'; Path=/; Max-Age=7776000; SameSite=Lax; Secure'
 }
 const eventID=crypto.randomUUID()
 // Pixel blockers must never prevent the first-party CAPI fallback.
 try{if(safePixelLocation()&&install())(window as W).fbq?.('trackSingle',id,event,params,{eventID})}catch{/* Independent server fallback. */}
 if(process.env.NEXT_PUBLIC_META_CAPI_ENABLED==='true')void fetch('/api/meta/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({event,eventID,path:window.location.pathname,params}),keepalive:true}).catch(()=>undefined)
 return eventID
}
export function useMetaChoice(){
 const [choice,setChoice]=useState<Choice>(null),[ready,setReady]=useState(false)
 useEffect(()=>{
  const refresh=()=>{setChoice(readChoice());setReady(true)}
  refresh();window.addEventListener(changeEvent,refresh);window.addEventListener('storage',refresh);window.addEventListener('focus',refresh)
  return ()=>{window.removeEventListener(changeEvent,refresh);window.removeEventListener('storage',refresh);window.removeEventListener('focus',refresh)}
 },[])
 return {choice,ready}
}
export function MetaTracking(){
 const pathname=usePathname()
 const {choice}=useMetaChoice()
 const last=useRef('')
 const lastFirstParty=useRef('')
 useEffect(()=>{
  if(lastFirstParty.current===pathname)return
  lastFirstParty.current=pathname
  trackWebsiteEvent('PageView')
  if(productTrackingPath(pathname))trackWebsiteEvent('ViewContent')
 },[pathname])
 useEffect(()=>{
  const w=window as W
  if(!/^\d{5,30}$/.test(id)||choice!=='allow'||!consent()||!safeLocation()){last.current='';if(w.__tbrPixelInitialized)w.fbq?.('consent','revoke');return}
  if(w.__tbrPixelInitialized)w.fbq?.('consent','grant')
  if(last.current===pathname)return
  const eventID=trackMetaBrowser('PageView')
  if(!eventID)return
  last.current=pathname
  if(productTrackingPath(pathname))trackMetaBrowser('ViewContent',{content_ids:[pathname.split('/').at(-1)],content_type:'product'})
 },[choice,pathname])
 // Tracking has no floating banner or persistent overlay on shopping pages.
 return null
}
export function MetaPrivacyChoices({compact=false,mobileTop=false}:{compact?:boolean;mobileTop?:boolean}={}){
 const pathname=usePathname()
 const {choice,ready}=useMetaChoice()
 const [error,setError]=useState(false)
 function choose(v:'allow'|'deny'){
  setError(false)
  try{
   // Revocation immediately stops future events, even if browser storage is unavailable.
   if(v==='deny'){(window as W).fbq?.('consent','revoke');document.cookie=key+'=; Path=/; Max-Age=0; SameSite=Lax; Secure';for(const name of ['_fbp','_fbc']){
    const expired=name+'=; Path=/; Max-Age=0; SameSite=Lax; Secure'
    document.cookie=expired
    document.cookie=expired+'; Domain=2takarbazar.com'
   }}
   document.cookie=legacyKey+'=; Path=/; Max-Age=0; SameSite=Lax; Secure'
   document.cookie=key+'='+v+'; Path=/; Max-Age=15552000; SameSite=Lax; Secure'
   if(readChoice()!==v)setError(true)
   if(v==='deny')void fetch('/api/meta/revoke-order-measurement',{method:'POST',keepalive:true}).then(r=>{if(!r.ok)setError(true)}).catch(()=>setError(true))
  }catch{setError(true)}
  window.dispatchEvent(new Event(changeEvent))
 }
 if(!ready||!/^\d{5,30}$/.test(id)||(compact&&choice==='deny'&&!error))return null
 if(mobileTop){
  if(!publicTrackingPath(pathname)||(choice!==null&&!error))return null
  return <section aria-label="Optional data sharing with Meta for advertising measurement" className="border-b border-slate-200 bg-white px-4 py-2 text-slate-900 md:hidden">
   <div className="mx-auto grid max-w-sm grid-cols-2 gap-3">
    <button type="button" className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700" onClick={()=>choose('deny')}>Skip</button>
    <button type="button" aria-label="Allow data sharing with Meta for advertising measurement" title="Share shopping activity with Meta for advertising measurement. You can turn this off in Privacy settings." className="min-h-11 rounded-xl bg-teal-700 px-3 text-sm font-semibold text-white shadow-sm hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700" onClick={()=>choose('allow')}>Allow data</button>
   </div>
   {error&&<p role="alert" className="mt-2 text-center text-xs">Preference could not be saved. <a href="/privacy" className="underline">Privacy settings</a></p>}
  </section>
 }
 const footerVisibility=choice===null&&publicTrackingPath(pathname)?'hidden md:flex':'flex'
 if(compact)return <section aria-label="Advertising measurement preferences" className={footerVisibility+" flex-wrap items-center justify-center gap-x-2 gap-y-1 py-2 text-xs leading-relaxed"}>
  <span>Optional Meta ad measurement. <a href="/privacy" className="underline">Privacy &amp; settings</a></span>
  {choice!=='allow'&&<button type="button" className="underline font-semibold" onClick={()=>choose('allow')}>Allow / অনুমতি দিন</button>}
  <button type="button" className="underline" onClick={()=>choose('deny')}>{choice==='allow'?'Turn off / বন্ধ করুন':'Decline / না'}</button>
  {error&&<span role="alert">Preference not saved. <a href="/privacy" className="underline">Privacy settings</a></span>}
 </section>
 return <section aria-label="Advertising measurement preferences" className="mt-4 rounded-xl border border-slate-200 p-4">
  <p className="text-sm">One optional choice: share public shopping activity, browser/IP and advertising identifiers, product IDs and your order's verified total with Meta for advertising measurement, including completed purchases for up to 30 days after checkout. Shopping works either way. / একবার অনুমতি দিন: কেনাকাটা ও সম্পন্ন অর্ডারের ঐচ্ছিক বিজ্ঞাপন পরিমাপ। অনুমতি ছাড়াও কেনাকাটা করা যাবে। <a href="/privacy" className="underline">Privacy / গোপনীয়তা</a></p>
  <p className="font-bold" role="status">{choice==='allow'?'Optional advertising measurement is on.':'Optional advertising measurement is off.'}</p>
  <p className="text-sm" lang="bn">{choice==='allow'?'ঐচ্ছিক বিজ্ঞাপন পরিমাপ চালু আছে।':'ঐচ্ছিক বিজ্ঞাপন পরিমাপ বন্ধ আছে।'}</p>
  <div className="mt-3 flex flex-wrap gap-2"><button type="button" className="btn-primary" disabled={choice==='allow'} onClick={()=>choose('allow')}>Allow / অনুমতি দিন</button><button type="button" className="btn-secondary" disabled={choice==='deny'} onClick={()=>choose('deny')}>Decline / অনুমতি প্রত্যাহার</button></div>
  {error&&<p role="alert">Preference update or pending-order withdrawal could not be confirmed. Retry withdrawal in Privacy settings.</p>}
 </section>
}

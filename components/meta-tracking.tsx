'use client'
import {useEffect,useRef,useState} from 'react'
import {usePathname} from 'next/navigation'
const key='2tbr-marketing-consent-v1'
const id=process.env.NEXT_PUBLIC_META_PIXEL_ID??''
type Fbq=((...args:unknown[])=>void)&{callMethod?:(...args:unknown[])=>void;queue?:unknown[][];loaded?:boolean;version?:string;push?:Fbq}
type W=Window&{fbq?:Fbq;_fbq?:Fbq;__tbrPixelInitialized?:boolean}
export const publicTrackingPath=(p:string)=>p==='/'||p==='/products'||p==='/cart'||p==='/checkout'||/^\/(products|vendor-products|preview-live\/product)\/[0-9a-f-]{36}$/i.test(p)
function safeLocation(){return window.location.protocol==='https:'&&window.location.hostname==='2takarbazar.com'&&publicTrackingPath(window.location.pathname)&&[...new URLSearchParams(window.location.search)].every(([k,v])=>['fbclid','utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id'].includes(k)&&v.length<=200&&/^[A-Za-z0-9_.~+ -]*$/.test(v))&&!window.location.hash}
function consent(){try{return localStorage.getItem(key)==='allow'}catch{return false}}
function install(){
 const w=window as W
 if(w.__tbrPixelInitialized)return true
 if(w.fbq)return false // Do not double-initialize an unrelated integration.
 const f: Fbq=(...args)=>{if(f.callMethod)f.callMethod(...args);else f.queue?.push(args)}
 f.queue=[];f.push=f;f.loaded=true;f.version='2.0';w.fbq=f;w._fbq=f
 f('consent','grant');f('set','autoConfig',false,id);f('init',id)
 const script=document.createElement('script');script.async=true;script.src='https://connect.facebook.net/en_US/fbevents.js';document.head.appendChild(script);w.__tbrPixelInitialized=true
 return true
}
export function trackMetaBrowser(event:'PageView'|'ViewContent'|'AddToCart'|'InitiateCheckout',params:Record<string,unknown>={}){
 if(typeof window==='undefined'||!/^\d{5,30}$/.test(id)||!consent()||!safeLocation())return
 if(!install())return
 const eventID=crypto.randomUUID()
 ;(window as W).fbq?.('trackSingle',id,event,params,{eventID})
 if(process.env.NEXT_PUBLIC_META_CAPI_ENABLED==='true')void fetch('/api/meta/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({event,eventID,path:window.location.pathname,params}),keepalive:true}).catch(()=>undefined)
 return eventID
}
export function MetaTracking(){
 const pathname=usePathname()
 const [choice,setChoice]=useState<'allow'|'deny'|null>(null),[ready,setReady]=useState(false),[eligible,setEligible]=useState(false),[show,setShow]=useState(false)
 const last=useRef('')
 const configured=/^\d{5,30}$/.test(id)
 useEffect(()=>{if(!configured)return;try{const v=localStorage.getItem(key);setChoice(v==='allow'||v==='deny'?v:null)}catch{}setReady(true)},[configured])
 useEffect(()=>{setEligible(configured&&safeLocation())},[configured,pathname])
 useEffect(()=>{if(!eligible||choice!=='allow'){last.current='';if((window as W).__tbrPixelInitialized)(window as W).fbq?.('consent','revoke');return}if((window as W).__tbrPixelInitialized)(window as W).fbq?.('consent','grant');if(last.current===pathname)return;last.current=pathname;trackMetaBrowser('PageView');if(/^\/(products|vendor-products|preview-live\/product)\/[0-9a-f-]{36}$/i.test(pathname))trackMetaBrowser('ViewContent',{content_ids:[pathname.split('/').at(-1)],content_type:'product'})},[eligible,choice,pathname])
 function choose(v:'allow'|'deny'){try{localStorage.setItem(key,v);document.cookie=key+'='+v+'; Path=/; Max-Age=15552000; SameSite=Lax; Secure'}catch{return}setChoice(v);setShow(false);if(v==='deny'){(window as W).fbq?.('consent','revoke');last.current=''}else if((window as W).__tbrPixelInitialized)(window as W).fbq?.('consent','grant')}
 if(!configured||!ready||!eligible)return null
 return choice===null||show?<aside role="region" aria-label="Optional advertising cookies" className="fixed bottom-20 left-3 right-3 z-50 mx-auto max-w-md rounded-xl border bg-white p-4 text-gray-900 shadow-lg"><p className="font-bold">Optional advertising measurement</p><p className="mt-1 text-sm">Allow Meta advertising measurement? Shopping works without it. / বিজ্ঞাপনের পরিমাপের জন্য ঐচ্ছিক অনুমতি।</p><div className="mt-3 flex flex-wrap gap-2"><button className="btn-primary" onClick={()=>choose('allow')}>Allow</button><button className="btn-secondary" onClick={()=>choose('deny')}>Decline</button><a className="underline text-sm" href="/privacy">Privacy</a></div></aside>:<button type="button" className="fixed bottom-20 right-3 z-40 rounded-md border bg-white px-2 py-1 text-xs text-gray-900" onClick={()=>setShow(true)}>Privacy choices</button>
}

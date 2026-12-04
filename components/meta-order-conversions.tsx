'use client'
import {useEffect,useRef} from 'react'
import {cookieValue,marketingConsentCookie} from '@/lib/website-measurement'
import {useMetaChoice} from './meta-tracking'
const allowed=()=>location.origin==='https://2takarbazar.com'&&cookieValue(document.cookie,marketingConsentCookie)==='allow'
export function MetaOrderConversions({orderIds}:{orderIds:string[]}){
 const started=useRef(false)
 const {choice}=useMetaChoice()
 useEffect(()=>{
  if(started.current||!allowed())return
  started.current=true
  void (async()=>{
   for(const orderId of orderIds.slice(0,10)){
    if(!allowed())break
    try{await fetch('/api/meta/conversions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({orderId}),keepalive:true})}catch{/* Never block account or shopping. Durable database claims prevent replay. */}
   }
  })()
 },[choice,orderIds])
 return null
}

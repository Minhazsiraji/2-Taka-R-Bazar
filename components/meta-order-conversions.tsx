'use client'
import {useEffect,useRef} from 'react'
const key='2tbr-marketing-consent-v1'
const allowed=()=>{try{return location.protocol==='https:'&&location.hostname==='2takarbazar.com'&&localStorage.getItem(key)==='allow'&&document.cookie.split(';').some(c=>c.trim()===key+'=allow')}catch{return false}}
export function MetaOrderConversions({orderIds}:{orderIds:string[]}){
 const started=useRef(false)
 useEffect(()=>{
  if(started.current||!allowed())return
  started.current=true
  void (async()=>{
   for(const orderId of orderIds.slice(0,10)){
    if(!allowed())break
    try{await fetch('/api/meta/conversions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({orderId}),keepalive:true})}catch{/* Never block account or shopping. Durable database claims prevent replay. */}
   }
  })()
 },[orderIds])
 return null
}

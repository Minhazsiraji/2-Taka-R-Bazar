'use client'
import {useEffect,useState,useTransition} from 'react'
import {useRouter} from 'next/navigation'
export function InboxReadMarker({conversation,ids,mark}:{conversation:string;ids:string[];mark:(conversation:string,ids:string[])=>Promise<boolean>}){
 const router=useRouter(),[failed,setFailed]=useState(false)
 const key=ids.join(',')
 useEffect(()=>{
  if(!key)return
  let active=true,started=false
  function run(){if(started||document.visibilityState!=='visible')return;started=true;void mark(conversation,key.split(',')).then(ok=>{if(!active)return;if(ok)router.refresh();else setFailed(true)}).catch(()=>{if(active)setFailed(true)})}
  run();document.addEventListener('visibilitychange',run)
  return ()=>{active=false;document.removeEventListener('visibilitychange',run)}
 },[conversation,key,mark,router])
 return failed?<p role="alert" className="error">Read status could not be saved. Refresh and try again.</p>:null
}

export function RefreshInbox(){const router=useRouter(),[pending,start]=useTransition();return <button type="button" disabled={pending} className="btn-secondary" onClick={()=>start(()=>router.refresh())}>{pending?'Refreshing…':'Refresh inbox'}</button>}

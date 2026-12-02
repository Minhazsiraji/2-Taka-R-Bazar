'use client'
import {useEffect,useState,useTransition,useRef} from 'react'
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

export function InboxAutoRefresh({stamp,selected,check}:{stamp:string;selected:boolean;check:()=>Promise<string|null>}){
 const router=useRouter(),[fresh,setFresh]=useState(false),[enabled,setEnabled]=useState(true),[pending,start]=useTransition(),busy=useRef(false)
 useEffect(()=>{setFresh(false)},[stamp])
 useEffect(()=>{
  if(!enabled)return
  let alive=true
  async function poll(){
   if(busy.current||document.visibilityState!=='visible')return
   busy.current=true
   try{const next=await check();if(alive&&next&&next!==stamp){setFresh(true);if(!selected)router.refresh()}}catch{/* Manual refresh remains available. */}finally{busy.current=false}
  }
  const timer=window.setInterval(poll,15000)
  return ()=>{alive=false;window.clearInterval(timer)}
 },[enabled,selected,stamp,check,router])
 return <div className="grid gap-2 mt-2"><label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Check for new messages every 15 seconds while inbox is visible</label>{fresh&&<div role="status" className="notice flex flex-wrap gap-2 items-center">New incoming message available. {selected?'Refresh after saving or sending your draft.':''}<button type="button" className="btn-secondary" disabled={pending} onClick={()=>{if(!selected||window.confirm('Refresh the inbox? Unsaved changes may be lost.'))start(()=>router.refresh())}}>Load new messages</button></div>}</div>
}

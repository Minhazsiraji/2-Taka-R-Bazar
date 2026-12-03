'use client'
import {useEffect,useState} from 'react'
import {createClient} from '@/lib/supabase/client'

type Channel='messenger'|'whatsapp'
type State='unlinked'|'pending'|'received'|'linked'|'wait'|'not_ready'|'conflict'
type Action='issue'|'status'|'confirm'|'revoke'
function LinkChannel({channel,label}:{channel:Channel;label:string}){
 const [state,setState]=useState<State>('unlinked'),[code,setCode]=useState(''),[busy,setBusy]=useState(true),[notice,setNotice]=useState('')
 async function act(action:Action){
  setBusy(true);setNotice('')
  try{
   const {data,error}=await createClient().rpc('crm_customer_link',{p_action:action,p_channel:channel})
   if(error||!data||typeof data.state!=='string')throw Error('Unavailable')
   const next=data.state as State
   if(action==='issue'&&typeof data.code==='string'&&/^2TBR LINK [a-f0-9]{32}$/.test(data.code))setCode(data.code)
   if(['linked','received','unlinked'].includes(next))setCode('')
   if(next==='wait'){setNotice('Please wait 30 seconds before generating a new code.');return}
   if(next==='not_ready'){setNotice('Send the code in your own business chat and check status first.');return}
   if(next==='conflict'){setNotice('This social identity is already linked. Contact support; no account was changed.');return}
   setState(next)
  }catch{setNotice('Linking service unavailable. Please try again later.')}finally{setBusy(false)}
 }
 useEffect(()=>{void act('status')},[])
 return <section className="mt-4 rounded-xl border border-slate-200 p-4">
  <h3 className="font-bold">{label}</h3>
  <p className="mt-1 text-sm" role="status">{state==='linked'?'Connected to this account':state==='received'?'Message received. Confirm only if you personally sent the code from your own account.':state==='pending'?'Waiting for your message. Codes expire after 10 minutes.':'Not connected'}</p>
  {code&&<div className="my-3 grid gap-2"><p className="text-sm">Send this exact one-time code to the official 2TBR {label} business chat. Never send it to another person or another business.</p><input className="input w-full font-mono" readOnly aria-label={label+' linking code'} value={code}/><button type="button" className="btn-secondary" onClick={async()=>{try{await navigator.clipboard.writeText(code);setNotice('Copied. Send only to the official 2TBR business chat.')}catch{setNotice('Select and copy the code above.')}}}>Copy linking message</button></div>}
  <div className="mt-3 flex flex-wrap gap-2">
   {state==='linked'?<button type="button" className="btn-secondary" disabled={busy} onClick={()=>{if(window.confirm('Disconnect this social account from your 2TBR account?'))void act('revoke')}}>Disconnect</button>:<>
    {state==='received'?<button type="button" className="btn-primary" disabled={busy} onClick={()=>void act('confirm')}>Confirm connection</button>:<button type="button" className="btn-primary" disabled={busy} onClick={()=>void act('issue')}>{state==='pending'?'Generate new code':'Generate linking code'}</button>}
    <button type="button" className="btn-secondary" disabled={busy} onClick={()=>void act('status')}>Check connection status</button>
   </>}
  </div>{notice&&<p className="mt-2 text-sm" role="status">{notice}</p>}
 </section>
}
export function SocialAccountLinks(){
 return <section className="mt-8 border-t border-slate-200 pt-5">
 <h2 className="text-xl font-black">Connected customer conversations / সংযুক্ত যোগাযোগ</h2>
 <p className="mt-3 text-sm">Optionally connect your own WhatsApp or Messenger conversation to this signed-in account, so support can identify your orders across channels. This is not a login method. No password, payment PIN or OTP is needed. Disconnect anytime.</p>
 <p className="mt-2 text-sm" lang="bn">আপনার নিজের WhatsApp বা Messenger চ্যাট ঐচ্ছিকভাবে এই অ্যাকাউন্টের সঙ্গে যুক্ত করুন। কোডটি শুধু 2TBR-এর অফিসিয়াল ব্যবসায়িক চ্যাটে পাঠান। অন্য কাউকে পাঠাবেন না। যেকোনো সময় সংযোগ বিচ্ছিন্ন করতে পারবেন।</p>
 <LinkChannel channel="whatsapp" label="WhatsApp"/><LinkChannel channel="messenger" label="Messenger"/>
 </section>
}

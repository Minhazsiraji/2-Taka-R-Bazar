'use client'
import {useState} from 'react'
import {useFormStatus} from 'react-dom'
const money=(v:number)=>'৳'+v.toLocaleString('en-BD',{maximumFractionDigits:2})
function Submit({valid}:{valid:boolean}){const {pending}=useFormStatus();return <button className="btn-primary" disabled={!valid||pending} type="submit">{pending?'Saving…':'Confirm agreed COD'}</button>}
export function CampaignCodFields({subtotal,city}:{subtotal:number;city:boolean}){
 const [discount,setDiscount]=useState('0'),[fee,setFee]=useState(''),[commission,setCommission]=useState('0')
 const d=Number(discount),f=Number(fee),c=Number(commission),total=Math.round((subtotal-d+f)*100)/100
 const valid=discount.trim()!==''&&fee.trim()!==''&&commission.trim()!==''&&[d,f,c].every(Number.isFinite)&&d>=0&&d<subtotal&&f>=0&&f<=10000&&c>=0&&c<=10000
 return <div className="grid gap-3">
 <p className="muted">Reference fee only: {city?'৳80 (verify Dhaka City boundary)':'৳120 outside Dhaka City'}. Enter the negotiated fee yourself, including zero.</p>
 <p>Original product value: <strong>{money(subtotal)}</strong></p>
 <label className="grid gap-1">Customer discount (BDT)<input className="border rounded-md p-2" name="discount" type="number" min="0" max={Math.max(0,subtotal-0.01)} step="0.01" required value={discount} onChange={e=>setDiscount(e.target.value)}/></label>
 <label className="grid gap-1">Agreed delivery fee (BDT)<input className="border rounded-md p-2" name="fee" type="number" min="0" max="10000" step="0.01" required value={fee} onChange={e=>setFee(e.target.value)} placeholder="Enter fee, including 0"/></label>
 <label className="grid gap-1">Internal commission (BDT; not charged to customer)<input className="border rounded-md p-2" name="commission" type="number" min="0" max="10000" step="0.01" required value={commission} onChange={e=>setCommission(e.target.value)}/></label>
 <p className="text-xl font-black" aria-live="polite">Final COD: {valid?money(total):'Enter agreed amounts'}</p>
 <label className="grid gap-1">Agreement / adjustment note<input name="note" className="border rounded-md p-2" minLength={3} maxLength={500} required placeholder="Phone, Messenger or WhatsApp agreement"/></label>
 <label className="flex items-start gap-2"><input type="checkbox" name="attested" required/>Customer explicitly agreed to the final COD amount. I checked the address and negotiated values. No payment has been collected yet.</label>
 <Submit valid={valid}/>
 </div>
}

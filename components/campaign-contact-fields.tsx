'use client'
import {useState} from 'react'
import {validCampaignName,validCampaignPhone} from '@/lib/campaign-contact.mjs'
export function CampaignContactFields({initialName='',initialPhone=''}:{initialName?:string;initialPhone?:string}={}){
 const [name,setName]=useState(initialName),[phone,setPhone]=useState(initialPhone)
 return <>
 <label className="grid gap-1">Full name / পূর্ণ নাম<input className="input" name="contact_name" required minLength={4} maxLength={100} autoComplete="name" value={name} onChange={e=>{const v=e.target.value;setName(v);e.target.setCustomValidity(validCampaignName(v)?'':'Enter a real name with at least 4 characters.')}} placeholder="At least 4 characters"/></label>
 <label className="grid gap-1">Mobile / মোবাইল<input className="input" type="tel" inputMode="numeric" name="contact_phone" required minLength={11} maxLength={11} pattern="01[3-9][0-9]{8}" autoComplete="tel-national" value={phone} onChange={e=>{const v=e.target.value;setPhone(v);e.target.setCustomValidity(validCampaignPhone(v)?'':'Enter a valid 11-digit Bangladesh mobile number.')}} placeholder="01XXXXXXXXX"/></label>
 <p className="text-xs">We will contact this number to confirm your order. / এই নম্বরে যোগাযোগ করে অর্ডার নিশ্চিত করা হবে।</p>
 </>
}

'use client'
import {useState} from 'react'
import {campaignDistricts} from '@/lib/campaign-address.mjs'
export function CampaignAddressFields({initialDistrict='',initialThana='',initialAddress=''}:{initialDistrict?:string;initialThana?:string;initialAddress?:string}={}){
 const [district,setDistrict]=useState(initialDistrict)
 const [thana,setThana]=useState(initialThana)
 const areas=campaignDistricts.find(d=>d.name===district)?.areas??[]
 return <>
 <label className="grid gap-1">District / জেলা<select className="input" name="district" required value={district} onChange={e=>{setDistrict(e.target.value);setThana('')}}><option value="">Select district</option>{campaignDistricts.map(d=><option key={d.name} value={d.name}>{d.bn} / {d.name}</option>)}</select></label>
 <label className="grid gap-1">Thana / Upazila — থানা / উপজেলা<select className="input" name="thana" required disabled={!district} value={thana} onChange={e=>setThana(e.target.value)}><option value="">Select thana or upazila</option>{areas.map(a=><option key={a.name} value={a.name}>{a.bn} / {a.name}</option>)}</select></label>
 <label className="grid gap-1">Detailed address / বিস্তারিত ঠিকানা<input name="address" defaultValue={initialAddress} className="input" required minLength={10} maxLength={250} autoComplete="street-address" placeholder="House, road, area, landmark"/></label>
 <p className="text-sm">Home delivery · Delivery fee will be confirmed by staff.</p>
 </>
}

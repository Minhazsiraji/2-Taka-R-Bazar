import districts from './campaign-districts.json' with {type:'json'}
export const campaignDistricts=districts
export function formatCampaignAddress(district,thana,address){
 const d=districts.find(d=>d.name===district)
 const area=d?.areas.find(a=>a.name===thana)
 const detail=typeof address==='string'?address.trim():''
 if(!d||!area||detail.length<10||detail.length>250||/[\r\n]/.test(detail))return null
 const zone=area.zone==='city'?'Dhaka City — verify boundary':area.zone==='outside'?'Outside Dhaka City':'Delivery zone — review'
 const formatted=`[${zone}] ${d.name} / ${area.name} — ${detail}`
 return formatted.length<=350?formatted:null
}

import {formatCampaignAddress} from './campaign-address.mjs'
import {validCampaignName,validCampaignPhone} from './campaign-contact.mjs'
export function savedCampaignContact(order){
 if(!order)return undefined
 const match=typeof order.address==='string'?order.address.match(/^\[[^\]]+\] ([^/]+) \/ ([^—]+) — (.+)$/u):null
 const district=match?.[1].trim()??'',thana=match?.[2].trim()??'',address=match?.[3].trim()??''
 const validAddress=match&&formatCampaignAddress(district,thana,address)===order.address
 return {name:validCampaignName(order.contact_name)?order.contact_name:'',phone:validCampaignPhone(order.contact_phone)?order.contact_phone:'',district:validAddress?district:'',thana:validAddress?thana:'',address:validAddress?address:''}
}
export function validCampaignName(value){
 const name=String(value??'').trim()
 return [...name].length>=4&&[...name].length<=100&&[...name.replace(/[\s.'-]/g,'')].length>=4&&/^[\p{L}\p{M} .'-]+$/u.test(name)&&/\p{L}/u.test(name)
}
export function validCampaignPhone(value){return /^01[3-9][0-9]{8}$/.test(String(value??'').trim())}

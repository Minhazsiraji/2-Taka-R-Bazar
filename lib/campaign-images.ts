import variants from './campaign-image-variants.json'
const map:Record<string,string>=variants
export function campaignImage(url:string){
 const key=map[url]
 if(!key)return {src:url,srcSet:undefined,sizes:undefined}
 const base='/campaign-media/'+key
 return {src:base+'-320.webp',srcSet:base+'-320.webp 320w, '+base+'-640.webp 640w',sizes:'(max-width: 767px) 45vw, 220px'}
}

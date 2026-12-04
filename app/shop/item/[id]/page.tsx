import type {Metadata} from 'next'
import {notFound} from 'next/navigation'
import {cache} from 'react'
import {CampaignShop} from '@/components/campaign-shop'
import {getCustomerLanguage} from '@/lib/customer-language'
import {loadCampaignCatalog} from '@/lib/campaign-catalog'
import {productDescription,productSchema,productUrl,safeJson,uuid} from '@/lib/campaign-seo'
import {SITE_NAME} from '@/lib/site'
export const dynamic='force-dynamic'
type Props={params:Promise<{id:string}>}
const load=cache(async(id:string)=>{if(!uuid.test(id))return null;const {products,unavailable}=await loadCampaignCatalog();if(unavailable)throw Error('Catalog unavailable');return products.find(p=>p.product_id===id)??null})
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {id}=await params,p=await load(id)
 if(!p)return {title:'Product unavailable',robots:{index:false,follow:false}}
 const title=p.name+' | '+SITE_NAME,description=productDescription(p),url=productUrl(id)
 return {title:{absolute:title},description,alternates:{canonical:url},icons:{icon:[{url:"/campaign-media/brand-favicon-v1.png",type:"image/png",sizes:"64x64"}],apple:"/brand-mark-transparent.png"},openGraph:{title,description,url,type:'website',images:p.image_url?[{url:p.image_url,alt:p.name}]:undefined},twitter:{card:'summary',title,description,images:p.image_url?[p.image_url]:undefined}}
}
export default async function Page({params}:Props){
 const {id}=await params,p=await load(id)
 if(!p)notFound()
 return <><script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJson(productSchema(p))}}/><CampaignShop products={[p]} unavailable={false} {...await getCustomerLanguage()} detail={p} messengerUrl={process.env.CAMPAIGN_MESSENGER_URL}/></>
}

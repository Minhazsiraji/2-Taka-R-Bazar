import type {Metadata} from 'next'
import {CampaignShop} from '@/components/campaign-shop'
import {loadCampaignCatalog} from '@/lib/campaign-catalog'
import {getCustomerLanguage} from '@/lib/customer-language'
import {collectionSchema,safeJson,shopTitle,shopDescription,shopUrl} from '@/lib/campaign-seo'
export const dynamic='force-dynamic'
export const metadata:Metadata={title:{absolute:shopTitle},description:shopDescription,alternates:{canonical:shopUrl},icons:{icon:[{url:"/campaign-media/brand-favicon-v1.png",type:"image/png",sizes:"64x64"}],apple:"/brand-mark-transparent.png"},openGraph:{type:'website',title:shopTitle,description:shopDescription,url:shopUrl,locale:'bn_BD',alternateLocale:['en_BD']},twitter:{card:'summary',title:shopTitle,description:shopDescription}}
export default async function CampaignShopPage({searchParams}:{searchParams:Promise<{q?:string}>}){
 const [{products,unavailable},language,query]=await Promise.all([loadCampaignCatalog(),getCustomerLanguage(),searchParams])
 const q=typeof query.q==='string'?query.q.slice(0,100):''
 return <>{!unavailable&&!q&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJson(collectionSchema(products))}}/>}<CampaignShop products={products} unavailable={unavailable} {...language} initialQuery={q} messengerUrl={process.env.CAMPAIGN_MESSENGER_URL}/></>
}

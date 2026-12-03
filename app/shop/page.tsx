import type {Metadata} from 'next'
import {CampaignShop} from '@/components/campaign-shop'
import {loadCampaignCatalog} from '@/lib/campaign-catalog'
import {getCustomerLanguage} from '@/lib/customer-language'
export const dynamic='force-dynamic'
export const metadata:Metadata={title:'Exclusive Products | 2TBR',description:'Shop selected direct-sale products from 2TBR.'}
export default async function CampaignShopPage({searchParams}:{searchParams:Promise<{q?:string}>}){
 const {products,unavailable}=await loadCampaignCatalog()
 return <CampaignShop products={products} unavailable={unavailable} {...await getCustomerLanguage()} initialQuery={(await searchParams).q??""} messengerUrl={process.env.CAMPAIGN_MESSENGER_URL}/>
}

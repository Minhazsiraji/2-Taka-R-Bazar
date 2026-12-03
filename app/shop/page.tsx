import type {Metadata} from 'next'
import {createClient} from '@/lib/supabase/server'
import type {PublicVendorBookingProduct} from '@/lib/public-vendor-booking'
import {CampaignShop} from '@/components/campaign-shop'

export const dynamic='force-dynamic'
export const metadata:Metadata={title:'Exclusive Products | 2TBR',description:'Shop published direct-sale products from 2TBR.',robots:{index:false,follow:false}}
export default async function CampaignShopPage(){
 const db=await createClient()
 const {data,error}=await db.rpc('get_public_launch_catalog',{p_product_id:null})
 const products=(Array.isArray(data)?data:[] as PublicVendorBookingProduct[]).filter((p:PublicVendorBookingProduct)=>p.launch_enabled===true&&!p.offer_id&&(!p.offer_kind||p.offer_kind==='SOLO')&&Number(p.approved_unit_price)>0) as PublicVendorBookingProduct[]
 return <CampaignShop products={products} unavailable={Boolean(error)}/>
}

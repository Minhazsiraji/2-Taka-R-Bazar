import 'server-only'
import {createClient} from '@/lib/supabase/server'
import type {PublicVendorBookingProduct} from '@/lib/public-vendor-booking'
export async function loadCampaignCatalog(){
 const db=await createClient()
 const [catalog,settings]=await Promise.all([db.rpc('get_public_launch_catalog',{p_product_id:null}),db.from('campaign_storefront_products').select('product_id').eq('enabled',true)])
 if(catalog.error||settings.error||!Array.isArray(catalog.data))return {products:[] as PublicVendorBookingProduct[],unavailable:true}
 const ids=new Set((settings.data??[]).map(p=>p.product_id))
 const products=(catalog.data as PublicVendorBookingProduct[]).filter(p=>ids.has(p.product_id)&&p.launch_enabled===true&&!p.offer_id&&Number(p.approved_unit_price)>0)
 return {products,unavailable:false}
}

import type {PublicVendorBookingProduct} from '@/lib/public-vendor-booking'
import {SITE_URL,SITE_NAME} from '@/lib/site'
export const shopUrl=SITE_URL+'/shop'
export const shopTitle='খেজুরের গুড়, রস ও গ্রোসারি | Online Grocery Bangladesh | '+SITE_NAME
export const shopDescription='2-Taka-R-Bazar থেকে খেজুরের পাটালি গুড়, ঝোলা গুড়, ট্রে প্যাক গুড়, খেজুরের রস ও গ্রোসারি অর্ডার করুন। হোম ডেলিভারি ও চূড়ান্ত COD মূল্য নিশ্চিত করা হয় অর্ডারের পর।'
export const productPath=(id:string)=>'/shop/item/'+id
export const productUrl=(id:string)=>SITE_URL+productPath(id)
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
export const safeJson=(v:unknown)=>JSON.stringify(v).replace(/</g,'\\u003c')
export const priceText=(p:PublicVendorBookingProduct)=>'৳'+Number(p.approved_unit_price).toLocaleString('en-BD',{maximumFractionDigits:2})
export function productDescription(p:PublicVendorBookingProduct){return p.name+' — '+p.package_size+', '+priceText(p)+'. Home delivery order request; delivery fee and final COD confirmed before dispatch.'}
export function collectionSchema(products:PublicVendorBookingProduct[]){return {'@context':'https://schema.org','@type':'CollectionPage',url:shopUrl,name:shopTitle,description:shopDescription,inLanguage:['bn-BD','en'],mainEntity:{'@type':'ItemList',itemListElement:products.map((p,i)=>({'@type':'ListItem',position:i+1,url:productUrl(p.product_id),name:p.name}))}}}
export function productSchema(p:PublicVendorBookingProduct){const url=productUrl(p.product_id);return {'@context':'https://schema.org','@graph':[{'@type':'Product','@id':url+'#product',name:p.name,url,description:productDescription(p),category:p.category,image:p.image_url?[p.image_url]:undefined,offers:{'@type':'Offer',url,price:Number(p.approved_unit_price).toFixed(2),priceCurrency:'BDT',availability:Number(p.available_quantity??0)>0?'https://schema.org/InStock':'https://schema.org/OutOfStock',seller:{'@type':'Organization',name:SITE_NAME,url:SITE_URL}}},{'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Shop',item:shopUrl},{'@type':'ListItem',position:2,name:p.name,item:url}]}]}}

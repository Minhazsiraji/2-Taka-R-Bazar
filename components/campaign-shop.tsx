'use client'
import Link from 'next/link'
import {CampaignShopFaq} from '@/components/campaign-shop-faq'
import {campaignImage} from '@/lib/campaign-images'
import {useState} from 'react'
import {CampaignFrame} from '@/components/campaign-frame'
import type {MarketplaceLanguage} from '@/lib/storefront-language'
import {addLaunchItems,readLaunchCart} from '@/lib/launch-cart'
import type {PublicVendorBookingProduct} from '@/lib/public-vendor-booking'

const money=(value:number)=>'৳'+Number(value).toLocaleString('en-BD',{maximumFractionDigits:2})
export function CampaignShop({products,unavailable,initialLanguage,hasLanguageCookie,initialQuery="",messengerUrl,detail}:{products:PublicVendorBookingProduct[];unavailable:boolean;initialLanguage:MarketplaceLanguage;hasLanguageCookie:boolean;initialQuery?:string;messengerUrl?:string;detail?:PublicVendorBookingProduct}){
 const [notice,setNotice]=useState('')
 const [query,setQuery]=useState(initialQuery)
 const [added,setAdded]=useState('')
 const filtered=detail?products:products.filter(p=>[p.name,p.category,p.package_size].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
 function add(p:PublicVendorBookingProduct,buy:boolean){
  setAdded('')
  const stock=Number(p.available_quantity??0)
  const cart=readLaunchCart()
  if(cart.some(i=>i.offer_id)){setNotice('Your cart contains an existing offer. Review it before starting a direct order.');return}
  const current=cart.find(i=>i.product_id===p.product_id)
  if(!current&&cart.length>=6){setNotice('Choose up to six products per order.');return}
  if(stock<=0||(current&&!current.offer_id&&current.quantity>=stock)){setNotice('Available stock limit reached. Please review your cart.');return}
  if(!addLaunchItems([{product_id:p.product_id,quantity:1}])){setNotice('Your cart is full. Please review it before adding more.');return}
  setNotice('');setAdded(p.name)
  if(buy)window.location.assign('/checkout?campaign=1')
 }
 return <CampaignFrame initialLanguage={initialLanguage} hasLanguageCookie={hasLanguageCookie} searchValue={query} onSearchChange={detail?undefined:setQuery} messengerUrl={messengerUrl}>
  <section id="campaign-products" className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
   <p className="text-sm font-black uppercase tracking-wider text-teal-700">Exclusive Products</p>
   <h1 className="mt-2 text-3xl font-black sm:text-5xl">{detail?detail.name:<>খেজুরের গুড়, রস ও পছন্দের গ্রোসারি</>}</h1>
   {detail&&<Link href="/shop" className="underline text-sm">All products / সব পণ্য</Link>}<p className="mt-3 max-w-xl text-slate-600">Choose your products and submit an order request. Our team will contact you to confirm delivery charges, any negotiated discounts and the final payable amount before dispatch.</p>

   {notice&&<p className="mt-4 font-semibold text-teal-800" role="status">{notice} <Link className="underline" href="/cart?campaign=1">View cart</Link></p>}
   {unavailable?<p className="error mt-6" role="alert">Products could not load. Please refresh.</p>:filtered.length===0?<p className="mt-6">No products available.</p>:<div className="campaign-product-grid mt-6">{filtered.map((p,index)=>{
    const available=Number(p.available_quantity??0)>0
    return <article key={p.product_id} className="campaign-product-card flex flex-col rounded-3xl border border-slate-200 p-4">
     {p.image_url&&<img className="aspect-square w-full rounded-2xl object-contain" {...campaignImage(p.image_url)} alt={p.name+" — "+p.package_size} width={320} height={320} loading={index<2?"eager":"lazy"} fetchPriority={index===0?"high":"auto"} decoding="async"/>}
     <h2 className="mt-3 text-lg font-black">{detail?p.name:<Link prefetch={false} href={"/shop/item/"+p.product_id}>{p.name}</Link>}</h2><p className="text-sm text-slate-600">{p.package_size}</p>
     <p className="mt-3 text-xl font-black text-teal-800">{money(p.approved_unit_price)} {Number(p.old_price)>Number(p.approved_unit_price)&&<del className="ml-2 text-sm font-normal text-slate-500">{money(Number(p.old_price))}</del>}</p>
     <div className="campaign-product-actions mt-4 grid grid-cols-2 gap-2"><button className="btn-secondary" disabled={!available} onClick={()=>add(p,false)}>Add to cart</button><button className="btn-primary" disabled={!available} onClick={()=>add(p,true)}>{available?'Buy now':'Sold out'}</button></div>
    </article>
   })}</div>}
  </section>
  <CampaignShopFaq/><footer className="mx-auto max-w-6xl border-t border-slate-200 px-4 py-5 text-sm"><Link href="/privacy" className="underline">Privacy</Link> · <Link href="/terms" className="underline">Terms</Link> · <Link href="/return-policy" className="underline">Return policy</Link> · <Link href="/refund-policy" className="underline">Refund policy</Link></footer>
  {added&&<aside className="campaign-added" role="status"><strong>{added} added to your cart.</strong><div className="campaign-added-actions"><a className="btn-primary" href="/cart?campaign=1">View cart</a><button type="button" className="btn-secondary" onClick={()=>setAdded('')}>Continue shopping</button></div></aside>}
 </CampaignFrame>
}

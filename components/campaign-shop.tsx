'use client'
import Link from 'next/link'
import {useState} from 'react'
import {addLaunchItems,readLaunchCart} from '@/lib/launch-cart'
import type {PublicVendorBookingProduct} from '@/lib/public-vendor-booking'

const money=(value:number)=>'৳'+Number(value).toLocaleString('en-BD',{maximumFractionDigits:2})
export function CampaignShop({products,unavailable}:{products:PublicVendorBookingProduct[];unavailable:boolean}){
 const [notice,setNotice]=useState('')
 const [query,setQuery]=useState('')
 const filtered=products.filter(p=>[p.name,p.category,p.package_size].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
 function add(p:PublicVendorBookingProduct,buy:boolean){
  const stock=Number(p.available_quantity??0)
  const cart=readLaunchCart()
  if(cart.some(i=>i.offer_id)){setNotice('Your cart contains an existing offer. Review it before starting a direct order.');return}
  const current=cart.find(i=>i.product_id===p.product_id)
  if(!current&&cart.length>=6){setNotice('Choose up to six products per order.');return}
  if(stock<=0||(current&&!current.offer_id&&current.quantity>=stock)){setNotice('Available stock limit reached. Please review your cart.');return}
  if(!addLaunchItems([{product_id:p.product_id,quantity:1}])){setNotice('Your cart is full. Please review it before adding more.');return}
  setNotice(p.name+' added to your cart.')
  if(buy)window.location.assign('/checkout?campaign=1')
 }
 return <main className="public-marketplace-flat min-h-screen bg-white text-slate-900">
  <header className="border-b border-slate-200"><div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4"><Link href="/shop" className="font-black text-xl text-teal-800">2 Taka R Bazar</Link><Link className="btn-secondary" href="/checkout?campaign=1">My cart / কার্ট</Link></div></header>
  <section className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
   <p className="text-sm font-black uppercase tracking-wider text-teal-700">Exclusive Products</p>
   <h1 className="mt-2 text-3xl font-black sm:text-5xl">পছন্দের পণ্য, সরাসরি আপনার ঘরে</h1>
   <p className="mt-3 max-w-xl text-slate-600">Choose your products and submit an order request. Our team will contact you to confirm delivery charges, any negotiated discounts and the final payable amount before dispatch.</p>
   <label className="mt-6 block max-w-md">Search products<input type="search" className="input mt-1 w-full" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search / পণ্য খুঁজুন"/></label>
   {notice&&<p className="mt-4 font-semibold text-teal-800" role="status">{notice} <Link className="underline" href="/checkout?campaign=1">View cart</Link></p>}
   {unavailable?<p className="error mt-6" role="alert">Products could not load. Please refresh.</p>:filtered.length===0?<p className="mt-6">No products available.</p>:<div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{filtered.map(p=>{
    const available=Number(p.available_quantity??0)>0
    return <article key={p.product_id} className="flex flex-col rounded-3xl border border-slate-200 p-4">
     {p.image_url&&<img className="aspect-square w-full rounded-2xl object-contain" src={p.image_url} alt={p.name}/>}
     <h2 className="mt-3 text-lg font-black">{p.name}</h2><p className="text-sm text-slate-600">{p.package_size}</p>
     <p className="mt-3 text-xl font-black text-teal-800">{money(p.approved_unit_price)} {Number(p.old_price)>Number(p.approved_unit_price)&&<del className="ml-2 text-sm font-normal text-slate-500">{money(Number(p.old_price))}</del>}</p>
     <div className="mt-4 grid grid-cols-2 gap-2"><button className="btn-secondary" disabled={!available} onClick={()=>add(p,false)}>Add to cart</button><button className="btn-primary" disabled={!available} onClick={()=>add(p,true)}>{available?'Buy now':'Sold out'}</button></div>
    </article>
   })}</div>}
  </section>
  <footer className="mx-auto max-w-6xl border-t border-slate-200 px-4 py-5 text-sm"><Link href="/terms" className="underline">Terms</Link> · <Link href="/return-policy" className="underline">Return policy</Link> · <Link href="/refund-policy" className="underline">Refund policy</Link></footer>
 </main>
}

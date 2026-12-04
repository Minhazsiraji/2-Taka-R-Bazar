'use client'
import Link from 'next/link'
import {useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {usePathname,useRouter} from 'next/navigation'
import {CampaignHeader} from '@/components/campaign-header'
import '../app/campaign-shell.css'
import {MetaPrivacyChoices} from '@/components/meta-tracking'
import {HeaderCartCount} from '@/components/header-cart-count'
import {useStorefrontLanguage} from '@/lib/use-storefront-language'
import type {MarketplaceLanguage} from '@/lib/storefront-language'

export function CampaignFrame({children,initialLanguage,hasLanguageCookie,searchValue,onSearchChange,messengerUrl="https://m.me/222348314286085"}:{children:React.ReactNode;initialLanguage:MarketplaceLanguage;hasLanguageCookie:boolean;searchValue?:string;onSearchChange?:(value:string)=>void;messengerUrl?:string}){
 const [language,setLanguage]=useStorefrontLanguage(initialLanguage,hasLanguageCookie)
 const router=useRouter(),path=usePathname()
 const [mounted,setMounted]=useState(false);useEffect(()=>setMounted(true),[]);const bn=language==='bn'
 const links=[{href:'/shop',text:bn?'হোম':'Home',active:path==='/shop',icon:'M3 10 12 3l9 7v11h-6v-7H9v7H3z'},{href:'/cart?campaign=1',text:bn?'কার্ট':'Cart',active:path==='/cart'||path==='/checkout',icon:'M2 4h3l2.5 12h12l2.5-9H6M8 21h.01M18 21h.01'},{href:'/account?campaign=1',text:bn?'অ্যাকাউন্ট':'Account',active:path==='/account',icon:'M20 21v-2a7 7 0 0 0-14 0v2M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'}]
 return <main className="public-marketplace-flat customer-page-shell min-h-screen bg-white text-slate-900 campaign-shell">
  <CampaignHeader storefront campaign language={language} onLanguageChange={next=>{setLanguage(next);router.refresh()}} searchValue={searchValue} onSearchChange={onSearchChange} actionHref="/account?campaign=1" actionLabel={bn?'অ্যাকাউন্ট':'Account'}/>
  {children}
  {mounted&&createPortal(<div className="campaign-chat-links" role="group" aria-label="Shopping privacy and contact">
   <MetaPrivacyChoices floating/>
   <a href="https://wa.me/8801636057402" target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp" title="WhatsApp" style={{background:'#128C7E'}}><svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.5 11.5a8.5 8.5 0 0 1-12.7 7.4L3 20l1.3-4.5A8.5 8.5 0 1 1 20.5 11.5Z"/><path d="M8 8c-1 1 0 4 2 6s5 3 6 2l1-2-3-1-1 1c-2-1-3-2-3-3l1-1-1-3z"/></svg></a>
   {messengerUrl&&/^https:\/\/m\.me\/[a-zA-Z0-9._-]+$/.test(messengerUrl)&&<a href={messengerUrl} target="_blank" rel="noopener noreferrer" aria-label="Chat on Messenger" title="Messenger" style={{background:'#0866FF'}}><svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a9 9 0 0 1-9 8.5 10 10 0 0 1-3-.5L5 22v-4a8 8 0 0 1-2-6.5 9 9 0 0 1 18 0Z"/><path d="m6 14 5-5 3 3 4-3-5 6-3-3z"/></svg></a>}
  </div>,document.body)}
  <nav className="campaign-dock" aria-label="Campaign navigation">{links.map(item=><Link key={item.href} href={item.href} prefetch={false} aria-current={item.active?'page':undefined}><span className="relative"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={item.icon}/></svg>{item.href.startsWith('/cart')&&<HeaderCartCount/>}</span><span>{item.text}</span></Link>)}</nav>
 </main>
}

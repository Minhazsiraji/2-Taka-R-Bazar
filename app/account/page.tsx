import {cookies} from 'next/headers'
import {getViewer} from '@/lib/auth'
import {CampaignFrame} from '@/components/campaign-frame'
import {getCustomerLanguage} from '@/lib/customer-language'
import Link from 'next/link'
import {signOut} from '@/app/actions/auth'
import {AccountDashboard} from '@/components/account-dashboard'
import {STOREFRONT_LANGUAGE_COOKIE,isValidLanguagePreference,languageFromPreference} from '@/lib/storefront-language'
import './account-dashboard.css'
export const dynamic='force-dynamic'
export default async function AccountPage({searchParams}:{searchParams:Promise<{campaign?:string}>}){
 const [viewer,store]=await Promise.all([getViewer(),cookies()])
 if((await searchParams).campaign==="1")return <CampaignFrame {...await getCustomerLanguage()}><section className="mx-auto max-w-3xl px-4 py-6"><h1 className="mb-4 text-2xl font-black">Account</h1><div className="glass-panel grid gap-3 rounded-2xl p-4">{viewer.user?<><p>{viewer.profile?.full_name??"Customer"}</p><Link className="btn-primary" href="/account/orders?campaign=1">My orders</Link><Link className="btn-secondary" href="/notifications">Order updates &amp; device alerts</Link><Link className="btn-secondary" href="/privacy">Privacy and optional advertising preferences</Link><Link href="/profile" className="btn-secondary">Account settings</Link><form action={signOut}><button className="btn-secondary" type="submit">Sign out</button></form></>:<><Link className="btn-primary" href="/login?next=%2Faccount%3Fcampaign%3D1">Sign in</Link><Link className="btn-secondary" href="/signup">Sign up</Link></>}<Link className="btn-secondary" href="/shop">Continue shopping</Link></div></section></CampaignFrame>;const preference=store.get(STOREFRONT_LANGUAGE_COOKIE)?.value
 const {data:community}=viewer.profile?.community_id
  ?await viewer.supabase.from('communities').select('name').eq('id',viewer.profile.community_id).maybeSingle()
  :{data:null}
 const superAdmin=viewer.roles.has('super_admin')
 const operations=superAdmin||viewer.roles.has('admin')
 return <AccountDashboard name={viewer.profile?.full_name??''} communityName={community?.name??''}
  needsSetup={!viewer.profile?.full_name||!viewer.profile.phone||!viewer.profile.community_id||!viewer.profile.onboarding_completed_at}
  operations={operations} superAdmin={superAdmin} pickup={operations||viewer.roles.has('pickup_operator')}
  initialLanguage={languageFromPreference(preference)} hasLanguageCookie={isValidLanguagePreference(preference)}/>
}

import type { Metadata } from 'next'
import { PolicyPage } from '@/components/policy-page'
import { MetaPrivacyChoices } from '@/components/meta-tracking'
import {revokeCampaignMeasurement} from '@/app/actions/launch-orders'
import { SITE_URL } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Privacy Policy | গোপনীয়তা নীতি',
  description: 'Bilingual Privacy Policy explaining how 2-TAKA-R-BAZAR handles account, community, order, fulfilment and usage information.',
  alternates: { canonical: `${SITE_URL}/privacy` },
}

const sections = [
  {
    titleEn: 'Information we may process',
    titleBn: 'আমরা কোন তথ্য প্রক্রিয়া করতে পারি',
    bodyEn: <p>Depending on the feature you use, the platform may process your mobile number, account identifiers, selected community, order or commitment details, fulfilment information, referral activity, issue reports and technical usage information needed to operate and secure the service.</p>,
    bodyBn: <p>আপনি কোন feature ব্যবহার করছেন তার ওপর ভিত্তি করে platform আপনার mobile number, account identifier, নির্বাচিত community, order বা commitment-এর তথ্য, fulfilment information, referral activity, issue report এবং service চালানো ও নিরাপদ রাখার জন্য প্রয়োজনীয় technical usage information প্রক্রিয়া করতে পারে।</p>,
  },
  {
    titleEn: 'Why we use information',
    titleBn: 'তথ্য কেন ব্যবহার করা হয়',
    bodyEn: <p>We use information to verify accounts, place households in the correct community, run Community Pools and Group Deals, calculate qualified demand, support fulfilment, prevent abuse, resolve issues, improve the service and meet operational or legal obligations.</p>,
    bodyBn: <p>Account verify করা, সঠিক community-তে household যুক্ত করা, Community Pool ও Group Deal চালানো, qualified demand হিসাব করা, fulfilment support, abuse প্রতিরোধ, সমস্যা সমাধান, service উন্নত করা এবং প্রযোজ্য operational বা legal obligation পূরণের জন্য তথ্য ব্যবহার করা হয়।</p>,
  },
  {
    titleEn: 'Community and location privacy',
    titleBn: 'কমিউনিটি ও লোকেশন গোপনীয়তা',
    bodyEn: <p>Community assignment and nearby-deal features may use location-related information where enabled. Exact household GPS coordinates should not be exposed to other households or ordinary supplier-facing views. Supplier-facing demand is designed to be aggregated or privacy-qualified rather than showing an individual household's exact location or basket.</p>,
    bodyBn: <p>Community assignment এবং nearby-deal feature-এ প্রয়োজন হলে location-related information ব্যবহার হতে পারে। Exact household GPS অন্য household বা সাধারণ supplier-facing view-এ দেখানো উচিত নয়। Supplier-facing demand individual household-এর exact location বা basket দেখানোর বদলে aggregate বা privacy-qualified আকারে দেখানোর জন্য ডিজাইন করা হয়েছে।</p>,
  },
  {
    titleEn: 'Login and account security',
    titleBn: 'লগইন ও অ্যাকাউন্ট নিরাপত্তা',
    bodyEn: <p>Accounts use Google sign-in or a mobile number and password. Google supplies identity information such as your email; mobile contact numbers are not proof of phone ownership. Never share your password with another person. We may keep security logs and technical records needed to detect misuse, investigate incidents and protect accounts.</p>,
    bodyBn: <p>Google অথবা মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে সাইন ইন করা হয়। Google পরিচয়ের তথ্য দেয়, যেমন ইমেইল; মোবাইল যোগাযোগ নম্বর ফোনের মালিকানার প্রমাণ নয়। আপনার পাসওয়ার্ড অন্য কারও সাথে শেয়ার করবেন না। Misuse শনাক্ত করা, incident তদন্ত করা এবং account সুরক্ষিত রাখার জন্য প্রয়োজনীয় security log ও technical record রাখা হতে পারে।</p>,
  },
  {
    titleEn: 'Sharing and service providers',
    titleBn: 'তথ্য শেয়ার ও সেবা প্রদানকারী',
    bodyEn: <p>Information may be processed by service providers that help operate hosting, authentication, communications, analytics, payments or other platform functions. We do not intend supplier-facing workflows to expose more household-level information than is necessary for the relevant operational task.</p>,
    bodyBn: <p>Hosting, authentication, communication, analytics, payment বা অন্যান্য platform function চালাতে সহায়তাকারী service provider তথ্য প্রক্রিয়া করতে পারে। Supplier-facing workflow-এ সংশ্লিষ্ট operational কাজের জন্য যতটুকু household-level information প্রয়োজন তার বেশি দেখানো আমাদের উদ্দেশ্য নয়।</p>,
  },
  {
    titleEn: 'Optional advertising measurement',
    titleBn: 'ঐচ্ছিক বিজ্ঞাপন পরিমাপ',
    bodyEn: <><p>We count storefront page views, product views, cart additions and checkout starts in aggregate, independently of Meta. These counts use no analytics cookie or visitor profile. CRM also reports totals from genuine website orders. Optional Meta advertising measurement is off unless you choose Allow below. Meta Pixel and server measurement may share public shopping activity, genuine order requests and completed purchases (including product identifiers and verified total), advertising cookie identifiers, browser information and IP address with Meta for ad measurement. Meta may process information outside Bangladesh. Your permission cookie lasts up to 180 days; Meta may retain event information under its own privacy policy. Select Decline below at any time to switch off future optional advertising measurement immediately on this browser. If signed in, this also withdraws pending order measurement; use the separate withdrawal control below if confirmation fails. No application or approval is required. Shopping and checkout do not depend on permission. We do not send passwords, addresses or payment references through these tracking events.</p></>,
    bodyBn: <><p>ওয়েবসাইটে পেজ ও পণ্য দেখা, কার্টে যোগ করা এবং চেকআউট শুরুর মোট সংখ্যা আমরা Meta ছাড়াই গণনা করি। এ জন্য আলাদা অ্যানালিটিক্স কুকি বা ভিজিটর প্রোফাইল ব্যবহার করা হয় না। নিচে অনুমতি না দেওয়া পর্যন্ত ঐচ্ছিক Meta বিজ্ঞাপন পরিমাপ বন্ধ থাকে। অনুমতি দিলে Meta Pixel ও সার্ভারের মাধ্যমে কেনাকাটার সাধারণ কার্যক্রম, বিজ্ঞাপনের কুকি আইডি, ব্রাউজারের তথ্য ও IP ঠিকানা Meta-কে পাঠানো হতে পারে। Meta বাংলাদেশের বাইরেও তথ্য প্রক্রিয়া করতে পারে। অনুমতির কুকি সর্বোচ্চ ১৮০ দিন থাকে; Meta নিজের গোপনীয়তা নীতি অনুযায়ী ইভেন্টের তথ্য সংরক্ষণ করতে পারে। এখানে Decline নির্বাচন করে যেকোনো সময় এই ব্রাউজারে ভবিষ্যতের ঐচ্ছিক বিজ্ঞাপন পরিমাপ বন্ধ করতে পারবেন। লগইন করা থাকলে অপেক্ষমাণ অর্ডারের অনুমতিও প্রত্যাহার হবে। কোনো আবেদন বা অনুমোদনের প্রয়োজন নেই। কেনাকাটার জন্য অনুমতি বাধ্যতামূলক নয়। পাসওয়ার্ড, ঠিকানা ও পেমেন্ট রেফারেন্স এসব ইভেন্টে পাঠানো হয় না।</p><MetaPrivacyChoices /></>,
  },
  {
    titleEn: 'Retention and account records',
    titleBn: 'তথ্য সংরক্ষণ ও অ্যাকাউন্ট রেকর্ড',
    bodyEn: <p>Different records may need different retention periods for operations, accounting, fraud prevention, dispute handling, security and legal compliance. We aim to keep information only for as long as it remains reasonably needed for those purposes.</p>,
    bodyBn: <p>Operation, accounting, fraud prevention, dispute handling, security এবং legal compliance-এর জন্য বিভিন্ন record ভিন্ন সময় পর্যন্ত রাখতে হতে পারে। এসব উদ্দেশ্যে যতদিন যুক্তিসঙ্গতভাবে প্রয়োজন ততদিনই তথ্য রাখার লক্ষ্য থাকে।</p>,
  },
  {
    titleEn: 'Your choices and support',
    titleBn: 'আপনার পছন্দ ও সহায়তা',
    bodyEn: <p>You can update relevant profile or fulfilment information through available account controls. For privacy questions, corrections or account-related requests, use the official in-app support flow or contact business@agentsiraji.com.</p>,
    bodyBn: <p>Available account control ব্যবহার করে প্রাসঙ্গিক profile বা fulfilment information update করতে পারেন। Privacy question, correction বা account-related request-এর জন্য official in-app support flow ব্যবহার করুন অথবা business@agentsiraji.com-এ যোগাযোগ করুন।</p>,
  },
]

export default async function PrivacyPage({searchParams}:{searchParams:Promise<{order_measurement?:string}>}){
  const query=await searchParams;
  const measurement=process.env.NEXT_PUBLIC_META_CAMPAIGN_AUTOMATION_ENABLED==='true'?{titleEn:'Optional order measurement withdrawal',titleBn:'অর্ডারের ঐচ্ছিক বিজ্ঞাপন পরিমাপ প্রত্যাহার',bodyEn:<><p>If you choose Allow for optional advertising measurement, we keep the advertising matching context described above for up to 30 days to measure the order request and completed paid purchase even when you are offline. You can withdraw permission for all pending campaign order events here after signing in. This never changes your order or payment. Events already transmitted cannot be recalled.</p><form action={revokeCampaignMeasurement}><button type="submit" className="btn-secondary">Withdraw optional order measurement / অনুমতি প্রত্যাহার করুন</button></form>{query.order_measurement&&<p role="status">{query.order_measurement==='revoked'?'Order measurement permission withdrawn.':'Withdrawal not confirmed. Please retry.'}</p>}</>,bodyBn:<p>ঐচ্ছিক বিজ্ঞাপন পরিমাপের অনুমতি দিলে সর্বোচ্চ ৩০ দিন পর্যন্ত অর্ডারের বিজ্ঞাপন পরিমাপ হতে পারে। ভবিষ্যতের ইভেন্ট বন্ধ করতে উপরের বাটনে অনুমতি প্রত্যাহার করুন। অর্ডার ও পেমেন্ট পরিবর্তন হবে না।</p>}:null;
  return <PolicyPage
    titleEn="Privacy Policy"
    titleBn="গোপনীয়তা নীতি"
    summaryEn="This policy explains what information the platform may process, why it is used, and how community, account and fulfilment information is handled."
    summaryBn="এই নীতিতে platform কোন তথ্য প্রক্রিয়া করতে পারে, কেন ব্যবহার করা হয় এবং community, account ও fulfilment information কীভাবে পরিচালিত হয় তা ব্যাখ্যা করা হয়েছে।"
    sections={measurement?[...sections,measurement]:sections}
  />
}

import Link from 'next/link'
import {launchOrderState} from '@/lib/launch-order-state.mjs'
import {AdminShell} from '@/components/admin-shell'
import {requireSuperAdmin} from '@/lib/auth'
export const dynamic='force-dynamic'
export const metadata={title:'2TBR CRM | All orders',robots:{index:false,follow:false}}
export default async function AllOrders({searchParams}:{searchParams:Promise<{channel?:string}>}){
 const {supabase:db}=await requireSuperAdmin(),sp=await searchParams
 const channel=['website','whatsapp','messenger','manual'].includes(sp.channel??'')?sp.channel!:'all'
 const [web,social]=await Promise.all([
 db.from('launch_orders').select('id,contact_name,status,fulfillment_stage,payment_method,payment_status,total_amount,created_at').eq('is_test',false).order('created_at',{ascending:false}).limit(100),
 db.from('crm_manual_orders').select('id,customer_name,source,status,payment_method,payment_status,total_amount,created_at').eq('is_test',false).order('created_at',{ascending:false}).limit(100)])
 const rows=[...(web.data??[]).map(o=>({id:o.id,name:o.contact_name,channel:'website',status:launchOrderState(o),method:o.payment_method,payment:o.payment_status,total:o.total_amount,created:o.created_at,href:'/website-orders?order='+o.id})),...(social.data??[]).map(o=>({id:o.id,name:o.customer_name,channel:o.source,status:o.status,method:o.payment_method,payment:o.payment_status,total:o.total_amount,created:o.created_at,href:'/orders?order='+o.id+'#order-'+o.id}))].filter(o=>channel==='all'||o.channel===channel).sort((a,b)=>b.created.localeCompare(a.created))
 return <AdminShell><div className="grid gap-4"><header className="card"><p className="card-title">2TBR · Order control center</p><h1 className="text-3xl font-black">All retail orders</h1><p className="muted mt-2">Website/app and social orders in one queue. Open a record to manage its original order without creating a duplicate. Group and Pool settlement quotes remain separate.</p><div className="flex flex-wrap gap-2 mt-3">{['all','website','whatsapp','messenger','manual'].map(c=><Link key={c} className={channel===c?'btn-primary':'btn-secondary'} href={'/all-orders?channel='+c}>{c==='all'?'All channels':c==='website'?'Website / app':c==='whatsapp'?'WhatsApp':c==='messenger'?'Messenger':'Manual'}</Link>)}<Link href="/orders" className="btn-secondary">Create social order</Link></div></header>
 {web.error||social.error?<p role="alert" className="error">Some order records could not be loaded.</p>:null}
 <section className="card"><p className="muted">Latest 100 records per source; known website and social test orders excluded.</p><div className="grid gap-2 mt-3">{rows.length?rows.map(o=><Link href={o.href} key={o.channel+o.id} className="admin-ops-stat"><div className="flex flex-wrap justify-between gap-2"><strong>#{o.id.slice(0,8).toUpperCase()} · {o.name}</strong><strong>{o.total==null?'Total awaiting confirmation':'৳'+Number(o.total).toLocaleString('en-BD')}</strong></div><p className="muted">{o.channel} · {new Date(o.created).toLocaleString('en-BD',{timeZone:'Asia/Dhaka'})}</p><p>{o.status.replaceAll('_',' ')} · {o.method??'Payment not selected'} · {o.payment}</p></Link>):<p>No matching orders.</p>}</div></section></div></AdminShell>
}

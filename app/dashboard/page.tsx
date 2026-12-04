import Link from 'next/link'
import {launchOrderState} from '@/lib/launch-order-state.mjs'
import { AdminShell } from '@/components/admin-shell'
import { requireSuperAdmin } from '@/lib/auth'
import {reconcilePaidOrders,type OrderAmount} from '@/lib/paid-order-reconciliation'

export const dynamic = 'force-dynamic'
export const metadata = { title: '2TBR CRM | Sales overview', robots: { index: false, follow: false } }

export default async function CRMOverview() {
  const { supabase: db } = await requireSuperAdmin()
  const [customers, retail, joins, quotes, pending, verified, recentRetail, recentQuotes, social, socialDelivered, recentSocial] = await Promise.all([
    db.from('profiles').select('id', { count: 'exact', head: true }).not('onboarding_completed_at', 'is', null),
    db.from('launch_orders').select('id', { count: 'exact', head: true }).eq('is_test',false),
    db.from('simple_sale_cycle_members').select('customer_id', { count: 'exact', head: true }).eq('is_test',false),
    db.from('simple_sale_cycle_quotes').select('id', { count: 'exact', head: true }).eq('is_test',false),
    db.from('simple_sale_cycle_quotes').select('id', { count: 'exact', head: true }).eq('is_test',false).eq('status', 'payment_submitted'),
    db.from('simple_sale_cycle_quotes').select('id', { count: 'exact', head: true }).eq('is_test',false).not('payment_verified_at', 'is', null),
    db.from('launch_orders').select('id,customer_id,status,fulfillment_stage,payment_status,created_at').eq('is_test',false).order('created_at', { ascending: false }).limit(25),
    db.from('simple_sale_cycle_quotes').select('id,customer_id,cycle_id,status,created_at,order_id').eq('is_test',false).order('created_at', { ascending: false }).limit(25),
    db.from('crm_manual_orders').select('id',{count:'exact',head:true}).eq('is_test',false),
    db.from('crm_manual_orders').select('id',{count:'exact',head:true}).eq('status','delivered').eq('is_test',false),
    db.from('crm_manual_orders').select('id,source,status,payment_status,created_at').eq('is_test',false).order('created_at',{ascending:false}).limit(25)
  ])
  const count = (result: { count: number | null; error: unknown }) => result.error ? 'Unavailable' : result.count ?? 'Unavailable'
  // Only verified, delivered, non-test orders; quotes are not additional sales.
  async function paidOrders(source:'launch_orders'|'crm_manual_orders'){
    try{
      const rows:OrderAmount[]=[]
      for(let page=0;page<100;page++){
        const q=await db.from(source).select('id,subtotal,delivery_fee,total_amount',{count:'exact'}).eq('is_test',false).eq('payment_status','verified').eq(source==='launch_orders'?'fulfillment_stage':'status','delivered').order('id').range(page*500,page*500+499)
        if(q.error||q.count===null)return null
        rows.push(...(q.data??[]) as OrderAmount[])
        if(rows.length===q.count)return reconcilePaidOrders(rows)
        if(!q.data?.length||rows.length>q.count)return null
      }
      return null
    }catch{return null}
  }
  const [paidWebsite,paidSocial]=await Promise.all([paidOrders('launch_orders'),paidOrders('crm_manual_orders')])
  const bdt=(n:number)=>'BDT '+n.toLocaleString('en-BD',{minimumFractionDigits:2,maximumFractionDigits:2})
  const monthParts=new Intl.DateTimeFormat('en',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit'}).formatToParts(new Date())
  const month=monthParts.find(p=>p.type==='year')?.value+'-'+monthParts.find(p=>p.type==='month')?.value+'-01'
  const ledger=await db.rpc('finance_integrated_report',{p_month:month})
  const report=ledger.error?null:ledger.data
  const accountingFields=[['Product revenue','product_revenue'],['Delivery income','delivery_income'],['Cost of goods sold','cogs'],['Operating & financing expenses','operating_and_financing_expenses'],['Profit before tax','profit_before_tax'],['Customer refunds payable','customer_refund_payable'],['Unallocated COD liability','unallocated_cod_liability'],['Closing cash ledger','cash_close']]
  const metrics = [
    ['Social orders', count(social), 'Owner-recorded WhatsApp / Messenger / manual retail orders'],
    ['Delivered social orders', count(socialDelivered), 'Actual delivery confirmed; separate from website orders'],
    ['Registered households', count(customers), 'Completed onboarding; not the same as leads'],
    ['Retail order records', count(retail), 'All statuses; not realized sales'],
    ['Deal / Pool joins', count(joins), 'Participation records; not unique buyers'],
    ['Deal / Pool quotes', count(quotes), 'Quotes are not confirmed sales'],
    ['Transfers awaiting review', count(pending), 'Deal / Pool payment submissions'],
    ['Verified Deal / Pool quotes', count(verified), 'Verified payment timestamp present; not revenue']
  ]
  const entries = [
    ...(recentSocial.data ?? []).map(x=>({id:x.id,kind:'Social / '+x.source,status:x.status,payment:x.payment_status,date:x.created_at})),
    ...(recentRetail.data ?? []).map(x => ({ id: x.id, kind: 'Retail', status: launchOrderState(x), payment: x.payment_status, date: x.created_at })),
    ...(recentQuotes.data ?? []).map(x => ({ id: x.id, kind: 'Deal / Pool quote', status: x.status, payment: 'See settlement', date: x.created_at }))
  ].sort((a,b) => b.date.localeCompare(a.date)).slice(0,25)
  const errors = [customers,retail,joins,quotes,pending,verified,recentRetail,recentQuotes,social,socialDelivered,recentSocial].some(x=>x.error)
  return <AdminShell><div className="grid gap-5">
    <header className="card">
      <p className="card-title">2TBR · CRM sales operations</p>
      <h1 className="mt-1 text-3xl font-black">Sales overview</h1>
      <p className="muted mt-2">Read-only operational records from the current sales workflow. No imported historical orders or invented channel attribution.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href="/inbox" className="btn-secondary">Unified inbox</Link>
<Link href="/website-funnel" className="btn-secondary">Website funnel</Link>
<Link href="/meta-conversions" className="btn-secondary">Meta conversion tracking</Link>
        <Link href="/leads" className="btn-primary">Lead management</Link>
        <Link href="/orders" className="btn-primary">Social orders</Link><Link href="/website-orders" className="btn-secondary">Website order management</Link>
        
        
        
        
      </div>
    </header>
    {errors && <p role="alert" className="error">Some data could not be loaded. Missing metrics are not zero; the activity list may be incomplete.</p>}
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Operational metrics">
      {metrics.map(([label,value,note]) => <div key={label} className="admin-ops-stat"><p className="card-title">{label}</p><strong className="metric block">{value}</strong><p className="muted mt-1 text-xs">{note}</p></div>)}
    </section>
    <section className="card"><h2 className="section-title">Posted accounting — current Dhaka month</h2><p className="muted">Accrual ledger, not gross order totals. Only independently posted records are recognized. Current launch and social order reconciliation gaps are flagged. Tax and after-tax profit are unavailable until configured.</p>
    {!report?<p role="alert">Accounting report unavailable. Do not treat missing data as zero.</p>:<><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 mt-3">{accountingFields.map(([label,key])=><div className="admin-ops-stat" key={key}><p className="card-title">{label}</p><strong>{report[key]!=null&&Number.isFinite(Number(report[key]))?bdt(Number(report[key])):'Unavailable'}</strong></div>)}</div><p className="mt-3 font-bold">Source status: {report.certification==='SOURCE_RECONCILED_BEFORE_TAX'?'Reconciled before tax': 'Provisional — outstanding reconciliation'}</p>{Array.isArray(report.blockers)&&report.blockers.length>0&&<ul>{report.blockers.map((b:unknown,i:number)=><li key={i}>{String(b)}</li>)}</ul>}</>}
    <div className="flex flex-wrap gap-2 mt-3"><Link className="btn-primary" href="/retail-finance">Retail actuals &amp; reconciliation</Link><a className="btn-secondary" href="https://2takarbazar.com/super-admin/finance-report">Open existing finance report and evidence workflow</a></div>
    </section>
    <section className="card"><h2 className="section-title">Delivered and paid order reconciliation</h2><p className="muted">Gross verified order totals only. Deal and Pool orders already included in website records are not counted again. Not bank balance, net revenue or profit. Returns, actual costs and accounting entries require separate reconciliation.</p>
      <div className="grid gap-3 sm:grid-cols-2 mt-3">{([['Website',paidWebsite],['Social',paidSocial]] as const).map(([label,r])=><div key={label} className="admin-ops-stat"><strong>{label}</strong>{r?<><p>Paid and delivered: {r.count}</p><p>Products: {bdt(r.goods)}</p><p>Delivery charged: {bdt(r.delivery)}</p><p className="font-bold">Gross order total: {bdt(r.total)}</p></>:<p role="alert">Unavailable: check source access or order totals.</p>}</div>)}</div>
      {paidWebsite&&paidSocial&&<p className="font-bold mt-3">Combined gross verified order value: {bdt(paidWebsite.total+paidSocial.total)}</p>}
    </section>
    <section className="card">
      <h2 className="section-title">Unified sales activity</h2>
      <p className="muted mt-1">Website and social orders plus deal/pool quotes. Quotes are not confirmed sales. Known CRM test orders are excluded; known shared test quotes excluded.</p>
      {!entries.length ? <p className="muted mt-3">{recentRetail.error || recentQuotes.error ? 'Activity unavailable' : 'No activity found'}</p> :
      <div className="overflow-x-auto"><table className="mt-3 w-full text-left text-sm"><thead><tr className="border-b"><th className="p-2">Type</th><th className="p-2">Record</th><th className="p-2">Status</th><th className="p-2">Payment</th><th className="p-2">Created (Dhaka)</th></tr></thead><tbody>
        {entries.map(x => <tr className="border-b" key={x.kind + x.id}><td className="p-2">{x.kind}</td><td className="p-2 font-mono">{x.kind==='Retail'?<Link className="underline" href={'/website-orders?order='+x.id}>{x.id.slice(0,8)}</Link>:x.id.slice(0,8)}</td><td className="p-2">{x.status}</td><td className="p-2">{x.payment}</td><td className="p-2">{new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Dhaka'}).format(new Date(x.date))}</td></tr>)}
      </tbody></table></div>}
    </section>
    <section className="card"><h2 className="section-title">Channel readiness</h2><div className="mt-3 grid gap-2 sm:grid-cols-3">
      <div className="admin-ops-stat"><strong>Website / app</strong><p className="muted text-sm">Shared commerce records; origin attribution pending.</p></div>
      <div className="admin-ops-stat"><strong>Messenger</strong><p className="muted text-sm">Inbound and outbound owner test passed; broader customer permissions require verification.</p></div>
      <div className="admin-ops-stat"><strong>WhatsApp</strong><p className="muted text-sm">Production incoming and outgoing replies tested successfully.</p></div>
    </div></section>
  </div></AdminShell>
}

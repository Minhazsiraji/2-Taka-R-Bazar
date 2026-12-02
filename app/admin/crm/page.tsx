import Link from 'next/link'
import { AdminShell } from '@/components/admin-shell'
import { requireSuperAdmin } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const metadata = { title: '2TBR CRM | Sales overview', robots: { index: false, follow: false } }

export default async function CRMOverview() {
  const { supabase: db } = await requireSuperAdmin()
  const [customers, retail, joins, quotes, pending, verified, recentRetail, recentQuotes] = await Promise.all([
    db.from('profiles').select('id', { count: 'exact', head: true }).not('onboarding_completed_at', 'is', null),
    db.from('launch_orders').select('id', { count: 'exact', head: true }),
    db.from('simple_sale_cycle_members').select('customer_id', { count: 'exact', head: true }),
    db.from('simple_sale_cycle_quotes').select('id', { count: 'exact', head: true }),
    db.from('simple_sale_cycle_quotes').select('id', { count: 'exact', head: true }).eq('status', 'payment_submitted'),
    db.from('simple_sale_cycle_quotes').select('id', { count: 'exact', head: true }).not('payment_verified_at', 'is', null),
    db.from('launch_orders').select('id,customer_id,status,payment_status,created_at').order('created_at', { ascending: false }).limit(25),
    db.from('simple_sale_cycle_quotes').select('id,customer_id,cycle_id,status,created_at,order_id').order('created_at', { ascending: false }).limit(25)
  ])
  const count = (result: { count: number | null; error: unknown }) => result.error ? 'Unavailable' : result.count ?? 'Unavailable'
  const metrics = [
    ['Registered households', count(customers), 'Completed onboarding; not the same as leads'],
    ['Retail order records', count(retail), 'All statuses; not realized sales'],
    ['Deal / Pool joins', count(joins), 'Participation records; not unique buyers'],
    ['Deal / Pool quotes', count(quotes), 'Quotes are not confirmed sales'],
    ['Transfers awaiting review', count(pending), 'Deal / Pool payment submissions'],
    ['Verified Deal / Pool quotes', count(verified), 'Verified payment timestamp present; not revenue']
  ]
  const entries = [
    ...(recentRetail.data ?? []).map(x => ({ id: x.id, kind: 'Retail', status: x.status, payment: x.payment_status, date: x.created_at })),
    ...(recentQuotes.data ?? []).map(x => ({ id: x.id, kind: 'Deal / Pool quote', status: x.status, payment: 'See settlement', date: x.created_at }))
  ].sort((a,b) => b.date.localeCompare(a.date)).slice(0,25)
  const errors = [customers,retail,joins,quotes,pending,verified,recentRetail,recentQuotes].some(x=>x.error)
  return <AdminShell><div className="grid gap-5">
    <header className="card">
      <p className="card-title">2TBR · CRM V1 foundation</p>
      <h1 className="mt-1 text-3xl font-black">Sales overview</h1>
      <p className="muted mt-2">Read-only operational records from the current sales workflow. No imported historical orders or invented channel attribution.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href="/admin/crm/inbox" className="btn-secondary">Unified inbox</Link>
        <Link href="/admin/crm/leads" className="btn-primary">Lead management</Link>
        <Link href="/admin/customers" className="btn-secondary">Customers</Link>
        <Link href="/admin/launch-orders" className="btn-secondary">Retail orders</Link>
        <Link href="/admin/order-tracking" className="btn-secondary">Deal / Pool tracking</Link>
        <Link href="/admin/offer-settlement" className="btn-secondary">Payment review</Link>
      </div>
    </header>
    {errors && <p role="alert" className="error">Some data could not be loaded. Missing metrics are not zero; the activity list may be incomplete.</p>}
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Operational metrics">
      {metrics.map(([label,value,note]) => <div key={label} className="admin-ops-stat"><p className="card-title">{label}</p><strong className="metric block">{value}</strong><p className="muted mt-1 text-xs">{note}</p></div>)}
    </section>
    <section className="card">
      <h2 className="section-title">Recent sales activity</h2>
      <p className="muted mt-1">Orders and quotes are separate lifecycle records. Do not sum them as sales.</p>
      {!entries.length ? <p className="muted mt-3">{recentRetail.error || recentQuotes.error ? 'Activity unavailable' : 'No activity found'}</p> :
      <div className="overflow-x-auto"><table className="mt-3 w-full text-left text-sm"><thead><tr className="border-b"><th className="p-2">Type</th><th className="p-2">Record</th><th className="p-2">Status</th><th className="p-2">Payment</th><th className="p-2">Created (Dhaka)</th></tr></thead><tbody>
        {entries.map(x => <tr className="border-b" key={x.kind + x.id}><td className="p-2">{x.kind}</td><td className="p-2 font-mono">{x.id.slice(0,8)}</td><td className="p-2">{x.status}</td><td className="p-2">{x.payment}</td><td className="p-2">{new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Dhaka'}).format(new Date(x.date))}</td></tr>)}
      </tbody></table></div>}
    </section>
    <section className="card"><h2 className="section-title">Channel readiness</h2><div className="mt-3 grid gap-2 sm:grid-cols-3">
      <div className="admin-ops-stat"><strong>Website / app</strong><p className="muted text-sm">Shared commerce records; origin attribution pending.</p></div>
      <div className="admin-ops-stat"><strong>Messenger</strong><p className="muted text-sm">Not connected or verified.</p></div>
      <div className="admin-ops-stat"><strong>WhatsApp</strong><p className="muted text-sm">Not connected or verified.</p></div>
    </div></section>
  </div></AdminShell>
}

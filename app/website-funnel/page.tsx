import Link from 'next/link'
import {AdminShell} from '@/components/admin-shell'
import {requireSuperAdmin} from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const metadata = {title: '2TBR CRM | Website funnel'}

type Day = {
  day: string
  page_views: number
  product_views: number
  cart_additions: number
  checkout_starts: number
  order_requests: number
  purchases: number
  purchase_bdt: number
}
const columns = [
  ['page_views', 'Page views'],
  ['product_views', 'Product views'],
  ['cart_additions', 'Cart additions'],
  ['checkout_starts', 'Checkout starts'],
  ['order_requests', 'Order requests'],
  ['purchases', 'Paid and delivered'],
  ['purchase_bdt', 'Purchase value (BDT)'],
] as const
const number = new Intl.NumberFormat('en-BD', {maximumFractionDigits: 2})
const date = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka'})

export default async function WebsiteFunnel() {
  const {supabase} = await requireSuperAdmin()
  const {data, error} = await supabase.rpc('website_funnel_report')
  const days: Day[] = Array.isArray(data) ? data : []

  return (
    <AdminShell>
      <section className="card">
        <h1 className="text-3xl font-black">Website funnel</h1>
        <p className="muted">The last seven calendar days in Dhaka time. Shopping activity is counted without Meta or a visitor ID. Totals count actions across visits. Orders come from genuine website records. Purchase value includes the confirmed delivery charge.</p>
        <Link className="btn-secondary mt-3" href="/dashboard">Sales overview</Link>
        {error ? <p role="alert" className="mt-4">Website funnel data is temporarily unavailable.</p> : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr><th scope="col">Day</th>{columns.map(([key, label]) => <th scope="col" key={key} className="p-2 text-right">{label}</th>)}</tr></thead>
              <tbody>{days.map(day => (
                <tr key={day.day}>
                  <th scope="row" className="whitespace-nowrap">{date.format(new Date(day.day + 'T00:00:00Z'))}</th>
                  {columns.map(([key]) => <td className="p-2 text-right tabular-nums" key={key}>{number.format(day[key])}</td>)}
                </tr>
              ))}</tbody>
              <tfoot><tr><th scope="row">Total</th>{columns.map(([key]) => <td key={key} className="p-2 text-right font-bold tabular-nums">{number.format(days.reduce((sum, day) => sum + Number(day[key]), 0))}</td>)}</tr></tfoot>
            </table>
          </div>
        )}
      </section>
    </AdminShell>
  )
}

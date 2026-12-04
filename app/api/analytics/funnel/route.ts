import {NextResponse} from 'next/server'
import {createClient} from '@supabase/supabase-js'
import {eventUuid, isFunnelEvent, measurementOrigin} from '@/lib/website-measurement'

export const dynamic = 'force-dynamic'
const reply = (status: number) => new NextResponse(null, {status, headers: {'Cache-Control': 'no-store'}})
const buckets = new Map<string, {minute: number; count: number}>()

export async function POST(req: Request) {
  if (!measurementOrigin(req) || !req.headers.get('content-type')?.startsWith('application/json')) return reply(403)
  const ip = req.headers.get('cf-connecting-ip')
  if (!ip || ip.length > 64) return reply(403)
  // Edge-only abuse control. No IP, page URL or stable browser ID is written to analytics.
  const minute = Math.floor(Date.now() / 60_000)
  if (buckets.size >= 5000) {
    for (const [key, bucket] of buckets) if (bucket.minute !== minute) buckets.delete(key)
    if (buckets.size >= 5000) return reply(429)
  }
  const bucket = buckets.get(ip)
  if (!bucket || bucket.minute !== minute) buckets.set(ip, {minute, count: 1})
  else if (++bucket.count > 60) return reply(429)
  const key = process.env.META_WEBSITE_DISPATCH_KEY
  if (!key || !/^[a-f0-9]{64}$/.test(key)) return reply(503)
  if (Number(req.headers.get('content-length') ?? 0) > 160) return reply(413)
  try {
    const raw = await req.text()
    if (raw.length > 160) return reply(413)
    const data = JSON.parse(raw)
    if (!data || Object.keys(data).length !== 2 || !isFunnelEvent(data.event)
      || typeof data.eventID !== 'string' || !eventUuid.test(data.eventID)) return reply(400)
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {auth: {persistSession: false, autoRefreshToken: false}})
    const result = await db.rpc('website_funnel_count', {p_event: data.event, p_id: data.eventID, p_key: key})
    return reply(result.error || !result.data ? 503 : 204)
  } catch {
    return reply(503)
  }
}

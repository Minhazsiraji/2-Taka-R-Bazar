import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const route=readFileSync('app/api/meta/conversions/route.ts','utf8')
const sql=readFileSync('docs/meta-conversion-claims.sql','utf8')
const browser=readFileSync('components/meta-order-conversions.tsx','utf8')
const funnel=readFileSync('components/meta-tracking.tsx','utf8')
test('verified conversion request is customer-owned, consented and never accepts a browser-supplied price',()=>{
 assert.match(route,/db.auth.getUser\(\)/)
 assert.match(route,/cookie\(cookies,'2tbr-marketing-consent-v1'\)!=='allow'/)
 assert.match(route,/Object.keys\(b\).length!==1/)
 assert.match(route,/meta_claim_order_event/)
 assert.match(route,/custom_data.currency='BDT';custom_data.value=Number\(c.value\)/)
 assert.match(route,/receipt\?\.events_received!==1/)
 assert.doesNotMatch(route,/payment_reference|contact_phone|user\.email|staff_note/)
 assert.match(sql,/customer_id=u and not is_test/)
 assert.match(sql,/primary key\(order_id,event_name\)/)
 assert.match(sql,/o.payment_status<>'verified' or o.fulfillment_stage<>'delivered'/)
 assert.match(sql,/commerce_uat_customer_fixtures/)
 assert.match(sql,/t<start_at/)
 assert.match(sql,/revoke all on function public.meta_claim_order_event/)
})
test('no conversion pixel is loaded on order details; only the authenticated server endpoint is called',()=>{
 assert.match(browser,/localStorage.getItem\(key\)==='allow'/)
 assert.match(browser,/\/api\/meta\/conversions/)
 assert.doesNotMatch(browser,/fbq|connect.facebook.net/)
})
test('real ad click attribution is consent gated and the same browser event ID is sent to CAPI',()=>{
 assert.match(funnel,/!consent\(\)\|\|!safeLocation\(\)/)
 assert.match(funnel,/search\).get\('fbclid'\)/)
 assert.match(funnel,/_fbc=fb.1./)
 assert.match(funnel,/\{eventID\}/)
 assert.match(funnel,/JSON.stringify\(\{event,eventID,path:/)
})

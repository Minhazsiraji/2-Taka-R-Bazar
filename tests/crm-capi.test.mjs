import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const db=readFileSync('docs/crm/crm-business-messaging-capi.sql','utf8')
const server=readFileSync('docs/crm/crm-capi-server-only.sql','utf8')
const edge=readFileSync('supabase/functions/crm-meta-conversions/index.ts','utf8')
const inbound=readFileSync('supabase/functions/crm-meta-inbound/index.ts','utf8')
test('business messaging events use genuine source state, attribution and consent',()=>{
 assert.match(db,/capture_method='provider'/)
 assert.match(db,/status='delivered' and payment_status='verified'/)
 assert.match(db,/unique\(source_id,event_name\)/)
 assert.match(db,/2TBR ADS ALLOW/);assert.match(db,/2TBR ADS STOP/)
 assert.match(db,/notice_at is null/);assert.match(db,/no_ad_click/)
 assert.match(db,/sha256\(convert_to\(i.external_id/)
 assert.match(db,/page_scoped_user_id/);assert.match(db,/whatsapp_business_account_id/)
 assert.match(server,/grant execute on function public.crm_capi_claim_server.*to service_role/)
 assert.match(server,/revoke all on function public.crm_capi_claim_server.*from public,anon,authenticated/)
})
test('provider sender authenticates owner, maps channel, checks actual response and never retries uncertain sends',()=>{
 assert.match(edge,/\/auth\/v1\/user/);assert.match(edge,/role=eq.super_admin/)
 assert.match(edge,/asset\+"\/dataset"/);assert.match(edge,/id==="982045901349974"/)
 assert.match(edge,/events_received===1/);assert.match(edge,/crm_capi_claim_server/);assert.match(edge,/crm_capi_finish_server/)
 assert.doesNotMatch(edge,/test_event_code|console\.log|customer_name|payment_reference/)
})
test('signed webhook captures referral only from incoming ad messages',()=>{
 assert.match(inbound,/crypto.subtle.verify\("HMAC"/)
 assert.match(inbound,/m.referral\?\.source_type==='ad'/)
 assert.match(inbound,/crm_capture_capi_referral/)
})
test('CRM hooks are owner protected and use only persisted source records',()=>{
 for(const file of ['app/leads/page.tsx','app/orders/page.tsx','app/meta-conversions/page.tsx']){const s=readFileSync(file,'utf8');assert.match(s,/requireSuperAdmin/);assert.match(s,/sendSocialConversion/)}
 assert.match(readFileSync('app/orders/page.tsx','utf8'),/!result.error&&action==='delivered'/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const sql=readFileSync('docs/crm/verified-customer-links.sql','utf8')
const grants=readFileSync('docs/crm/verified-customer-links-service-grants.sql','utf8')
const inbox=readFileSync('app/inbox/page.tsx','utf8')
test('identity links require both channels to be proven independently',()=>{assert.match(sql,/unique index crm_verified_link_identity_active/);assert.match(sql,/unique index crm_verified_link_profile_channel_active/);assert.match(sql,/auth.uid\(\)/);assert.match(sql,/ch.received_at is null/);assert.match(sql,/ch.expires_at<=now_at/);assert.match(sql,/sha256\(convert_to/);assert.match(sql,/code redacted/);assert.match(sql,/on conflict do nothing/);assert.match(sql,/revoke all on function public.crm_customer_link/);assert.match(grants,/grant usage on schema crm_link_private to service_role/);assert.doesNotMatch(grants,/grant usage on schema private to service_role/)})
test('CRM link lookups remain owner-only and exclude test orders',()=>{assert.match(inbox,/await requireSuperAdmin\(\)/);assert.match(inbox,/crm_verified_customer_links/);assert.match(inbox,/\.is\('revoked_at',null\)/);assert.match(inbox,/eq\('is_test',false\)/);assert.match(inbox,/Do not infer ownership from a phone number/)})

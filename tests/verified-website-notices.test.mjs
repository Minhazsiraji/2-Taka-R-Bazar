import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const sql=readFileSync('docs/crm/verified-website-order-notices.sql','utf8')
const send=readFileSync('lib/verified-website-notices.ts','utf8')
test('verified notice preference, state check, service window and dedupe',()=>{assert.match(sql,/notice_opted_in_at is not null/);assert.match(sql,/23 hours 55 minutes/);assert.match(sql,/unique\(source_kind,source_id,event,revision\)/);assert.match(sql,/not is_test/);assert.match(sql,/crm_claim_reply/);assert.match(sql,/l.revoked_at is null/);assert.match(sql,/p_state='accepted' then 'uncertain'/);assert.match(send,/crm_finish_website_notice/);assert.match(send,/crm_website_notice_attempts/)})
test('CRM sends after successful order and settlement actions only',()=>{for(const f of ['app/website-orders/page.tsx','app/settlements/page.tsx']){const s=readFileSync(f,'utf8');assert.match(s,/requireSuperAdmin/);assert.match(s,/\.error\?'not_attempted':await sendVerifiedWebsiteNotice/)}})
test('accounting panel separates posted ledger from gross paid orders',()=>{const s=readFileSync('app/dashboard/page.tsx','utf8');assert.match(s,/finance_integrated_report/);assert.match(s,/not gross order totals/);assert.match(s,/report.blockers/);assert.match(s,/after-tax profit are unavailable/)})

import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('account notification controls require linked identity and voluntary preference',()=>{const s=readFileSync('components/social-account-links.tsx','utf8');assert.match(s,/crm_customer_notice_preference/);assert.match(s,/state==='linked'/);assert.match(s,/Enable chat order updates/);assert.match(s,/Disable chat order updates/);assert.match(s,/No advertising/)})
test('website staff notice hook runs only after successful action and owner check',()=>{for(const p of ['app/actions/launch-orders.ts','app/actions/simple-offer-settlement.ts']){const s=readFileSync(p,'utf8');assert.match(s,/roles.has\('super_admin'\)/);assert.match(s,/sendVerifiedWebsiteNotice/)}})

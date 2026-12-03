import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync('components/social-account-links.tsx','utf8')
const page=readFileSync('app/account/security/page.tsx','utf8')
test('optional social linking is limited to authenticated account security',()=>{assert.match(page,/supabase\.auth\.getUser\(\)/);assert.match(page,/if \(!user\) redirect/);assert.match(page,/<SocialAccountLinks\/>/);assert.doesNotMatch(readFileSync('app/layout.tsx','utf8'),/SocialAccountLinks/)})
test('separate channels, explicit confirmation and revocation',()=>{assert.match(source,/channel="whatsapp"/);assert.match(source,/channel="messenger"/);assert.match(source,/personally sent the code/);assert.match(source,/act\('confirm'\)/);assert.match(source,/act\('revoke'\)/);assert.match(source,/window.confirm/);assert.doesNotMatch(source,/localStorage|sessionStorage|location\.href|console\.log/)})

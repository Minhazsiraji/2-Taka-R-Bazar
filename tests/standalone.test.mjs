import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
test('standalone routes and owner checks',()=>{for(const p of ['dashboard','leads','inbox'])assert.match(readFileSync('app/'+p+'/page.tsx','utf8'),/await requireSuperAdmin\(\)/);assert.match(readFileSync('lib/auth.ts','utf8'),/super_admin/);assert.match(readFileSync('lib/supabase/server.ts','utf8'),/2tbr-crm-auth-token/);assert.equal(existsSync('app/signup'),false)})

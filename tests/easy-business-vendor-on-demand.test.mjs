import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
const legacy=read('app/admin/easy-business/page.tsx')
const source=read('app/admin/offers/page.tsx')
const form=read('components/admin-simple-offer-form.tsx')
const actions=read('app/actions/simple-offers.ts')

test('Canonical offer entry accepts active non-demo masters without mandatory SEO enrichment',()=>{
 assert.match(legacy,/redirect\('\/admin\/offers'\)/)
 assert.match(source,/\.eq\('active',true\)\.eq\('is_demo',false\)/)
 assert.match(source,/AdminSimpleOfferForm/)
 assert.doesNotMatch(source,/publishedIds|benchmarkByProduct|poolLaunchChecklist/)
})
test('Vendor configuration is separate; every sale type shares the approved offer form',()=>{
 const supplier=read('app/admin/group-deals/page.tsx')
 assert.match(supplier,/action=\{linkSupplierProduct\}/)
 assert.match(supplier,/action=\{linkSupplierAccount\}/)
 for(const kind of ['SOLO','GROUP_DEAL','COMMUNITY_POOL'])assert.ok(form.includes(kind))
 assert.match(form,/Blank preserves the live shared balance/)
 assert.match(form,/Stock is shared across all three sale types/)
 assert.match(actions,/admin_save_simple_offer_with_tiers/)
})
test('Offer publication does not fabricate stock, orders, payment, or Finance postings',()=>{
 for(const bad of ["from('own_product_inventory').insert","from('commerce_offers').insert","from('commerce_supplier_stock').insert","from('supplier_products').insert","service_role","enablePurchase","updateLedger"]){
   assert.ok(!source.includes(bad),bad)
   assert.ok(!actions.includes(bad),bad)
 }
 assert.match(actions,/requireAdmin\(\)/)
 assert.match(actions,/if\(error\)return \{ok:false/)
 assert.match(form,/go to manual approval/)
})

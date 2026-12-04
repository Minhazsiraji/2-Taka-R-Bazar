import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {campaignDistricts,formatCampaignAddress} from '../lib/campaign-address.mjs'
import {savedCampaignContact} from '../lib/campaign-checkout-profile.mjs'
test('saved contact round trips only a server-validated address',()=>{
 const d=campaignDistricts[0],a=d.areas[0],address='Synthetic qualification address'
 assert.deepEqual(savedCampaignContact({contact_name:'Sample Customer',contact_phone:'01700000000',address:formatCampaignAddress(d.name,a.name,address)}),{name:'Sample Customer',phone:'01700000000',district:d.name,thana:a.name,address})
})
test('invalid historic details are not silently prefilled',()=>{
 assert.deepEqual(savedCampaignContact({contact_name:'1234',contact_phone:'no',address:'[Unknown] A / B — unknown address'}),{name:'',phone:'',district:'',thana:'',address:''})
 assert.equal(savedCampaignContact(null),undefined)
})
test('guest entry is campaign-only and disabled until server configuration is enabled',()=>{
 const form=readFileSync('components/launch-cart-checkout.tsx','utf8'),action=readFileSync('app/actions/launch-orders.ts','utf8'),page=readFileSync('app/checkout/page.tsx','utf8')
 assert.ok(form.includes('campaign&&guestCheckoutEnabled'))
 assert.ok(action.includes('CAMPAIGN_GUEST_CHECKOUT_ENABLED'))
 assert.ok(action.includes('signInAnonymously()'))
 assert.ok(action.includes('user.is_anonymous&&!campaign'))
 assert.ok(action.includes("db.rpc('campaign_guest_submit_order',{...args,p_key:guestCheckoutKey})"))
 assert.ok(action.includes('campaign&&campaignMeasurementConfigured()'))
 assert.ok(page.includes(".eq('customer_id',user.id).eq('campaign_order',true)"))
})

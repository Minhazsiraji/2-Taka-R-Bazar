import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync('components/meta-tracking.tsx','utf8')
const privacy=readFileSync('app/privacy/page.tsx','utf8')
const endpoint=readFileSync('app/api/meta/events/route.ts','utf8')

test('optional advertising tracker does not render shopping overlays',()=>{
 const tracker=source.split('export function MetaTracking(){')[1].split('export function MetaPrivacyChoices(')[0]
 assert.match(tracker,/return null/)
 assert.doesNotMatch(tracker,/<aside|<button|className=/)
 assert.match(privacy,/<MetaPrivacyChoices\s*\/>/)
 assert.doesNotMatch(source,/fixed bottom-|Optional advertising cookies/)
})
test('browser and server require an explicit unexpired allow choice',()=>{
 assert.doesNotMatch(source,/localStorage\.getItem\(key\)/)
 assert.match(source,/cookieValue\(document\.cookie,key\)/)
 assert.match(source,/!consent\(\)\|\|!safeLocation\(\)/)
 assert.match(endpoint,/cookieValue\(cookies,marketingConsentCookie\)!=='allow'/)
 assert.match(endpoint,/return response\(403\)/)
})
test('preferences are voluntarily selectable and revocable',()=>{
 assert.match(source,/choose\('allow'\)/)
 assert.match(source,/choose\('deny'\)/)
 assert.match(source,/fbq\?\.\('consent','revoke'\)/)
 assert.match(source,/Max-Age=0/)
 assert.match(source,/Max-Age=15552000/)
 assert.match(source,/dispatchEvent\(new Event\(changeEvent\)\)/)
 assert.match(privacy,/Shopping and checkout do not depend on permission/)
})

test('compact footer consent is visible without blocking checkout, and identifiers require permission',()=>{
 const shop=readFileSync('components/campaign-shop.tsx','utf8'),checkout=readFileSync('components/launch-cart-checkout.tsx','utf8')
 assert.match(shop,/<footer[^>]*>[\s\S]*<MetaPrivacyChoices compact\/>/)
 assert.ok(shop.indexOf('<MetaPrivacyChoices compact/>')>shop.indexOf('<footer'))
 assert.match(checkout,/<Submit\/>\}[\s\S]*<MetaPrivacyChoices compact\/>/)
 assert.match(checkout,/checkoutReady,lines,metaChoice\]/)
 assert.match(source,/compact&&choice==='deny'&&!error/)
 assert.ok(source.indexOf('!consent()||!safeLocation()')<source.indexOf("document.cookie='_fbp="))
 assert.match(source,/crypto\.getRandomValues/)
 assert.match(source,/if\(click&&/)
 assert.doesNotMatch(checkout,/name="meta_order_measurement"/)
 const order=readFileSync('app/actions/launch-orders.ts','utf8')
 assert.match(order,/jar\.get\(marketingConsentCookie\)\?\.value==='allow'/)
 assert.match(source,/\/api\/meta\/revoke-order-measurement/)
 assert.match(endpoint,/cookieValue\(cookies,marketingConsentCookie\)!=='allow'/)
 assert.match(source,/Independent server fallback/)
})

test('mobile prompt offers Skip on the left and Allow data on the right',()=>{
 const mobile=source.split('if(mobileTop){')[1].split('const footerVisibility')[0]
 assert.match(mobile,/!publicTrackingPath\(pathname\)/)
 assert.match(mobile,/choice!==null&&!error/)
 assert.match(mobile,/md:hidden/)
 assert.match(mobile,/choose\('deny'\)\}>Skip<.*\n.*choose\('allow'\)\}>Allow data</)
 assert.match(source,/choice===null&&publicTrackingPath\(pathname\)\?'hidden md:flex'/)
 assert.match(readFileSync('components/pwa-register.tsx','utf8'),/<MetaPrivacyChoices mobileTop \/>/)
})

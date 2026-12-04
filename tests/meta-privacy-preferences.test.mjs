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

test('campaign privacy controls leave checkout and the policy link available',()=>{
 const shop=readFileSync('components/campaign-shop.tsx','utf8'),checkout=readFileSync('components/launch-cart-checkout.tsx','utf8')
 assert.match(shop,/<footer[^>]*>[\s\S]*href="\/privacy"/)
 assert.match(checkout,/<Submit\/>/)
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

test('campaign prompt floats above the chat stack and dismisses after either choice',()=>{
 const floating=source.split('if(floating){')[1].split('if(compact)')[0]
 assert.match(floating,/!publicTrackingPath\(pathname\)/)
 assert.match(floating,/choice!==null/)
 assert.match(floating,/choose\('deny'\)\}>Skip<[\s\S]*choose\('allow'\)\}>Allow data</)
 const frame=readFileSync('components/campaign-frame.tsx','utf8')
 assert.match(frame,/<div className="campaign-chat-links"[^>]*>\s*<MetaPrivacyChoices floating\/>\s*<a/)
 assert.equal(readFileSync('components/pwa-register.tsx','utf8').includes('MetaPrivacyChoices'),false)
 const css=readFileSync('app/campaign-shell.css','utf8')
 assert.match(css,/\.campaign-data-choice\s*\{[^}]*position: absolute;[^}]*bottom: calc\(100% \+/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync('components/meta-tracking.tsx','utf8')
const privacy=readFileSync('app/privacy/page.tsx','utf8')
const endpoint=readFileSync('app/api/meta/events/route.ts','utf8')

test('optional advertising tracker does not render shopping overlays',()=>{
 const tracker=source.split('export function MetaTracking(){')[1].split('export function MetaPrivacyChoices(){')[0]
 assert.match(tracker,/return null/)
 assert.doesNotMatch(tracker,/<aside|<button|className=/)
 assert.match(privacy,/<MetaPrivacyChoices\s*\/>/)
 assert.doesNotMatch(source,/fixed bottom-|Optional advertising cookies/)
})
test('browser and server require an explicit unexpired allow choice',()=>{
 assert.match(source,/localStorage\.getItem\(key\)/)
 assert.match(source,/document\.cookie\.split\(';'\)\.some/)
 assert.match(source,/!consent\(\)\|\|!safeLocation\(\)/)
 assert.match(endpoint,/2tbr-marketing-consent-v1=allow/)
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

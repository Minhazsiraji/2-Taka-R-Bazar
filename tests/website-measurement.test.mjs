import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {
  cookieValue, facebookBrowserCookie, facebookClick, facebookClickCookie,
  marketingConsentCookie, measurementOrigin, validEventPath,
} from '../lib/website-measurement.ts'

test('Meta preference uses the current choice and never falls back to an older allow', () => {
  assert.equal(marketingConsentCookie, '2tbr-marketing-consent-v2')
  assert.equal(cookieValue('2tbr-marketing-consent-v1=allow', marketingConsentCookie), undefined)
  assert.equal(cookieValue('2tbr-marketing-consent-v1=allow; 2tbr-marketing-consent-v2=deny', marketingConsentCookie), 'deny')
})

test('genuine Facebook click format is retained without accepting arbitrary cookie characters', () => {
  const click = 'Iw' + 'a'.repeat(250) + '~b_-c'
  assert.ok(facebookClick.test(click))
  assert.ok(facebookClickCookie.test('fb.2.1796382000000.' + click))
  assert.equal(facebookClick.test(click + ';foo'), false)
  assert.equal(facebookClickCookie.test('fb.1.1796382000000.' + 'a'.repeat(501)), false)
  assert.ok(facebookBrowserCookie.test('fb.1.1796382000000.3548721412'))
  assert.equal(facebookBrowserCookie.test('fb.1.1796382000000.a'), false)
})

test('website funnel rejects private paths and cross-origin transports', () => {
  const product = '01234567-89ab-40cd-81ef-0123456789ab'
  assert.equal(validEventPath('ViewContent', '/shop/item/' + product), true)
  assert.equal(validEventPath('ViewContent', '/shop'), false)
  assert.equal(validEventPath('PageView', '/account/orders'), false)
  assert.equal(validEventPath('InitiateCheckout', '/cart'), false)
  const origin = 'https://2takarbazar.com'
  const request = (url, headers) => new Request(url + '/api/analytics/funnel', {headers})
  assert.equal(measurementOrigin(request(origin, {origin, 'sec-fetch-site': 'same-origin'})), true)
  assert.equal(measurementOrigin(request(origin, {origin: 'https://test.example'})), false)
  assert.equal(measurementOrigin(request(origin, {origin, 'sec-fetch-site': 'cross-site'})), false)
  assert.equal(measurementOrigin(request('https://crm.2takarbazar.com', {origin})), false)
})

test('first-party funnel transports no stable ID and shares no request with Meta', () => {
  const analytics = readFileSync('lib/website-analytics.ts', 'utf8')
  assert.match(analytics, /credentials: 'omit'/)
  assert.match(analytics, /referrerPolicy: 'no-referrer'/)
  assert.doesNotMatch(analytics, /cookie|localStorage|sessionStorage|fbclid|facebook\.com/)
  const api = readFileSync('app/api/analytics/funnel/route.ts', 'utf8')
  assert.match(api, /p_event: data\.event, p_id: data\.eventID, p_key: key/)
  assert.doesNotMatch(api, /fetch\(|META_DATASET_ID|META_CAPI_ACCESS_TOKEN|user-agent/)
})

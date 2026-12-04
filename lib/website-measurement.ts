export const marketingConsentCookie = '2tbr-marketing-consent-v2'
export const funnelEvents = ['PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout'] as const
export type FunnelEvent = typeof funnelEvents[number]

export const eventUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const facebookClick = /^[A-Za-z0-9._~-]{1,500}$/
export const facebookBrowserCookie = /^fb\.\d{1,2}\.\d{13}\.\d{1,20}$/
export const facebookClickCookie = /^fb\.\d{1,2}\.\d{13}\.[A-Za-z0-9._~-]{1,500}$/
export function cookieValue(cookies: string, name: string) {
  return cookies.split(';').map(c => c.trim()).find(c => c.startsWith(name + '='))?.slice(name.length + 1)
}
export function productTrackingPath(path: string) {
  const match = /^\/(?:products|vendor-products|preview-live\/product|shop\/item|shop)\/([^/]+)$/.exec(path)
  return Boolean(match && eventUuid.test(match[1]))
}
export function publicTrackingPath(path: string) {
  return ['/', '/products', '/shop', '/cart', '/checkout'].includes(path) || productTrackingPath(path)
}
export function isFunnelEvent(event: unknown): event is FunnelEvent {
  return funnelEvents.some(name => name === event)
}
export function validEventPath(event: FunnelEvent, path: string) {
  if (event === 'ViewContent') return productTrackingPath(path)
  if (event === 'InitiateCheckout') return path === '/checkout'
  return publicTrackingPath(path)
}
export function measurementOrigin(req: Request) {
  const url = new URL(req.url)
  return url.origin === 'https://2takarbazar.com' && req.headers.get('origin') === url.origin
    && (req.headers.get('sec-fetch-site') ?? 'same-origin') === 'same-origin'
}

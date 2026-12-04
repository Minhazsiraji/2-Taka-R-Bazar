const CACHE = '2-taka-r-bazar-shell-v6-static-only'
const BRAND_ICON = '/notification-icon-v2.png?v=20260927'
const SHELL = ['/manifest.webmanifest',BRAND_ICON]

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('2-taka-r-bazar-shell-') && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.destination === 'document') return
  if (!(url.pathname.startsWith('/_next/static/') || ['/manifest.webmanifest','/brand-mark-teal.svg','/notification-icon-v2.png'].includes(url.pathname))) return
  event.respondWith(caches.open(CACHE).then(cache=>cache.match(request)).then(cached => cached || fetch(request).then(async response => {
    const control = response.headers.get('cache-control') || ''
    if(response.ok && response.type === 'basic' && !/(private|no-store|no-cache)/i.test(control)){
      const cache = await caches.open(CACHE)
      await cache.put(request,response.clone()).catch(()=>{})
    }
    return response
  })))
})

self.addEventListener('push', event => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data?.text?.() || '' } }
  const title = data.title || '2-TAKA-R-BAZAR'
  const options = {
    body: data.body || 'You have a new update.',
    icon: BRAND_ICON,
    badge: BRAND_ICON,
    tag: data.notificationId || undefined,
    renotify: data.priority === 'high',
    data: { href: data.href || '/notifications', notificationId: data.notificationId || null },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const href = event.notification?.data?.href || '/notifications'
  let targetUrl = new URL('/notifications', self.location.origin).href
  try {const candidate=new URL(href,self.location.origin);if(candidate.origin===self.location.origin)targetUrl=candidate.href} catch {}
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
      for (const client of clients) {
        if ('focus' in client) {
          if ('navigate' in client) client.navigate(targetUrl)
          return client.focus()
        }
      }
      return self.clients.openWindow ? self.clients.openWindow(targetUrl) : undefined
    })
  )
})

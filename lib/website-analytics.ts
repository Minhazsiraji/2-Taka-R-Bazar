'use client'
import {validEventPath, type FunnelEvent} from './website-measurement'

export function trackWebsiteEvent(event: FunnelEvent) {
  if (typeof window === 'undefined' || location.origin !== 'https://2takarbazar.com'
    || !validEventPath(event, location.pathname)) return
  try {
    void fetch('/api/analytics/funnel', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({event, eventID: crypto.randomUUID()}),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    // Measurement must never interrupt the storefront.
  }
}

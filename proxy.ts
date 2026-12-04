import type { NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/proxy'

const NOINDEX_PREFIXES = [
  '/cart',
  '/launch-orders',
  '/checkout',
  '/account',
  '/commerce',
  '/login',
  '/signup',
  '/auth',
  '/admin',
  '/super-admin',
  '/home',
  '/pool',
  '/orders',
  '/savings',
  '/community',
  '/pickup',
  '/pickup-ops',
  '/profile',
  '/notifications',
  '/subscription',
  '/onboarding',
  '/verify-otp',
  '/feedback',
  '/money',
  '/join',
  '/community-invite',
  '/group-deals',
  '/supplier',
  '/preview-demo',
  '/finance-uat',
  '/commerce-uat',
  '/qr',
]

function shouldNoIndex(pathname: string) {
  return NOINDEX_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

export async function proxy(request: NextRequest) {
  const response = await updateSession(request)

  if (request.nextUrl.pathname==='/shop' && request.nextUrl.searchParams.has('q')) response.headers.set('X-Robots-Tag','noindex, follow');
  if (shouldNoIndex(request.nextUrl.pathname)) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
    response.headers.set('Cache-Control', 'private, no-store, max-age=0')
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|maskable.svg|sw.js|.*\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}

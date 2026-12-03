# 2TBR Cloudflare migration — 2tbr-crm-staging

Status: staging branch, not deployed. Do not merge or move DNS until qualification.

Source: independent CRM source branch crm-standalone. Retain existing Vercel production as rollback; do not delete or promote any Vercel deployment. No data migration. Use existing Supabase project and public connection settings; runtime secrets must be set in Cloudflare only and never committed.

## Compatibility and build
Use current Cloudflare Next.js migration guide:
https://developers.cloudflare.com/workers/static-assets/migration-guides/vercel-to-workers/nextjs/
Start with vinext check in isolated checkout. Cloudflare recommends vinext for new migrations; preserve Next.js build scripts, compare with OpenNext only if compatibility or benchmark requires it. Review exact compatible package versions and commit generated lockfile; no unreviewed changes to source or dependencies. The app currently uses Next.js 16.4.2 and server-side proxy.ts; auth refresh, cookie writing, server actions, routing and cache semantics must pass. Website package has native sharp: locate actual imports and replace unsupported runtime operations with approved compatible alternatives before deployment; do not silently degrade product upload or introduce paid Images. Inspect all VERCEL_* dependencies, native modules, environment variable names (not values), OAuth callbacks, webhook URLs, scheduled tasks, push notification support and mobile API endpoints. Build and run local Workers-runtime tests; deploy only to 2tbr-crm-staging.workers.dev (actual account suffix to be confirmed), protected with Cloudflare Access where feasible. Do not enable paid resources.

## Required staging qualification
- Preserve UI, headers, CSS, media, mobile responsive behavior, noindex and cache control. Never cache authenticated or private data.
- Test signed-out, owner, non-owner and expired session. Check host-only cookies, CSRF, OAuth/password flows, logout and session refresh.
- Website: retail, Group Deal, Community Pool commitments, tier close, quote, delivery selection, payment submission/review, order, cancellation, product upload, inventory, all current admin routes and mobile API compatibility. No actual payment/notification to customers during testing. CRM: separate login, live read-only metrics, isolated lead creation and role tests, no real Meta events until authorized.
- Validate Free plan limits including bundle size, request CPU and requests/day at expected peak; if free plan fails, do not upgrade automatically.
- Confirm canonical links, robots, sitemap, SSL, DNS, redirects and production configuration. Keep site apex/www DNS records and mail records unchanged until approved cutover; record existing DNS for rollback. For CRM configure only the new subdomain after staging UAT.
- Cutover crm.2takarbazar.com only after successful tests and owner approval. Confirm public/private route behavior, monitoring, and actual origin. Roll back DNS to recorded Vercel configuration on critical failures. Do not delete Vercel until both apps are verified stable and rollback is no longer needed.

#!/usr/bin/env bash
set -euo pipefail
# Cloudflare Workers Builds staging-only entrypoint. Do not run on main.
# This intentionally creates no custom-domain route or paid cache binding.
# Run from a disposable repository checkout, with the provider's native
# deployment authentication and the correct staging Worker already selected.
export CI=true
npm ci
npx --yes --package=vinext@1.4.7 -- vinext init --platform=cloudflare --name 2tbr-website-staging --cdn-cache=none --data-cache=none --image-optimization=none
npm run deploy:vinext

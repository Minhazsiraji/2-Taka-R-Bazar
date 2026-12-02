# 2TBR CRM — V1 implementation contract

Status: isolated development branch; no production schema changes or live messaging.
Reference architecture: Super Mango CRM, adapted to existing 2TBR commerce.

## Scope
- Single owner workspace: unified inbox, customer 360, leads, follow-ups, order handoff, payments and reporting.
- Channels: Facebook Page Messenger, WhatsApp Business Cloud API, website and mobile app.
- Sales lanes: retail, Group Deal, Community Pool. Source channel and sales lane are independent dimensions.
- Keep existing storefront, mobile design, pricing, tiers, checkout, payment approval and inventory untouched.
- Start in /admin/crm with existing super-admin authorization; standalone CRM subdomain is optional after preview approval.

## Current commerce data
Current admin dashboard uses launch_orders, simple_sale_offers, simple_sale_cycles, simple_sale_cycle_members, simple_sale_cycle_quotes and profiles. Do not combine legacy orders/commerce tables by default. Review migrations and live state transitions before defining financial KPIs. A quote or join is not a sale. A quote converted to an order must be counted only once, through its canonical order linkage. Do not label existing records as website versus app unless an attribution signal exists.

## Implementation order
1. V1.0: read-only overview, accurate status counts, links to existing operational modules, owner-only permissions.
2. V1.1: additive CRM tables for contacts, channel identities (unique provider/account/external ID), conversations, messages (unique provider/account/message ID), leads, notes, follow-ups, attribution and order links; review role policies, consent, retention and deletion handling. Explicitly verified phone/account linking only; no automatic merge by name.
3. V1.2: separate Messenger and WhatsApp webhook adapters, HTTPS verification, raw-body HMAC, account allowlist, transactional idempotency, durable receipt, delivery status, retry handling. No public customer ingestion until owner-only test passes. Use dedicated 2TBR Meta assets; never reuse Super Mango credentials, dataset or customer records.
4. V1.3: website/app signup and inquiry events; attribution through allowed campaign identifiers; consent-aware tracking; anonymous activity remains aggregate until lawful identity association. Preserve first-touch and last-touch independently. Unknown remains unknown.
5. V1.4: inbox replies, owner-managed lead stages (New, Contacted, Qualified, Awaiting Commitment, Awaiting Confirmation, Awaiting Payment, Won, Lost), follow-up queue, notes, customer timeline. Outbound messaging only within permitted window or approved template; no marketing without applicable consent. No autonomous payment approval.
6. V1.5: lead-to-sale handoff using existing transactional APIs, existing price rules and idempotent order creation. Group Deal/Pool join first; lock tier; final quote; choose delivery; accept price/fee; submit payment; staff verifies; canonical order confirmation. Keep all payment records separate from claims; no sales before confirmed order; revenue definition tied to accounting status.
7. V1.6: channel and campaign performance, conversion rates, community-wise sales, repeat buyers, cancellations/refunds, realized net revenue and cost-per-acquisition only with reliable spend data. Server/browser conversion deduplication, no duplicate purchase events.
8. V1.7: optional Bangla/English/Banglish reply drafting, knowledge grounding in live product/offer data, owner handoff, opt-out, sending caps and cost controls. Default manual approval.

## Release gates
No existing customer or admin route overwritten; existing checkout regression passes. Non-owner access denied, no client secrets, no public message or customer data. Verify webhook signatures, replay dedup, identity conflicts, cross-channel conversion, quote/order double-count prevention, consent/opt-out, failed deliveries, manual payment integrity, cancellation/refund reconciliation and backup/rollback. Verify preview with owner and isolate test records. Build and runtime checks required before merge.

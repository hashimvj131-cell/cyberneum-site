# Cyberneum Plus implementation boundaries

All ten modules now have browser-based preview functionality. MyKSA is a directory, not a live LLM. Career is a fact-based text template, not a credential generator. Reminders export all-day calendar entries but do not send server alerts. Travel estimates are user-entered and never live quotes. Arabic translation is partial; complete localization and accessibility testing are required.

## Offers
Use authorized merchant inputs only. Stage a JSON array locally with:
`python stage_offers.py path/to/approved-offers.json --domain merchant.example`
Required fields: status (approved), is_sample (false), title, merchant, source_url, approved_by, currency (SAR), price_halalas (integer), verified_at and expires_at (ISO timestamps with timezone). Explicit merchant domain approval required. Validation rejects stale, expired, duplicate, sample and unauthorized-domain rows. It cannot verify the truth of a claimed price. Review the resulting runtime/offers.review.json before any publication; plus/offers.json stays empty. Never commit private approval metadata or customer data.
Run tests from local-ai: `python -m unittest test_stage_offers`.

## Account and payment foundation
backend/schema.sql is an unapplied Supabase/Postgres schema with own-user access and server-only entitlement writes. No real authentication project exists yet. Before enabling sync: decide data residency, consent, retention, deletion and privacy policy, test RLS with two users and anonymous sessions. Do not store passport/Iqama numbers, identity images or payment card data. Payment provider selection, merchant approval, legally authorized entity and signed webhook verification are prerequisites. Use test mode only; hosted checkout, idempotent renewal/cancellation webhook and account entitlement checks are not implemented. Never accept client-side payment success as authority.

## Deployment
Develop only on cyberneum-plus-phase1. Browser test all tools and Arabic RTL, offline behavior and mobile installation on HTTPS. Existing affiliate pages remain untouched except homepage link. No production release or billing. Local generation uses ComfyUI, Ollama, DuckDB and FFmpeg; the public web app does not expose local ports. Production AI requests and approved feed/media sync require a dedicated authenticated backend. 

## Development verification — 2026-12-04
- All ten customer sections now exist. Six previously planned modules have functional local-only tools. Existing shopping, deals, savings and budget prototypes are preserved.
- JavaScript source syntax parsed; 66 IDs checked with no duplicates or unresolved direct element references at verification time. PWA manifest parsed. Eight offer-rule tests passed in Node 22 using the extracted validator; initial isolated JS harness lacked URL support, so URL tests were rerun in Node. Eleven Python offer-staging unit cases passed against a copied core implementation in Python 3.13. Full repository/browser integration, actual Windows Python 3.11, PostgreSQL RLS and PWA installation were not tested.
- Repeat from repository root: `node tests/verify-preview.cjs`; from local-ai: `python -m unittest -v test_stage_offers`.
- Public offers list remains empty. No payment/account services connected; no main merge.
- Next independent tasks: finish Arabic dynamic localization; browser and PWA tests; expand learning and language content; add savings goal and watchlist; build authenticated account and payment test-mode contracts; implement approved local content export and data synchronization. Skip blocked tasks until authorized sources or credentials are available.

## Checkpoints — 2026-12-04
- PWA coherent shell caching and regression harness: https://github.com/hashimvj131-cell/cyberneum-site/commit/37fa957da55b14f063bc8fc604d1ece6d4c350b1 and https://github.com/hashimvj131-cell/cyberneum-site/commit/50e8bd7eb6222d91e0114e470b16faa3785eb9ff. Source retrieved; Node harness execution and browser testing remain pending.
- Account security baseline regression: https://github.com/hashimvj131-cell/cyberneum-site/commit/54e86e27963314cafd8cb93d32cc60245dab979e adds backend/verify_security.sql. On a disposable Supabase test database with schema.sql applied, run `psql -X -v ON_ERROR_STOP=1 -f backend/verify_security.sql` using an authorized test connection. Checks RLS enabled, anonymous table/column access, client entitlement write privileges and expected entitlement policy set. Read-only checks inside a rolled-back transaction; no customer records. Source committed, SQL execution not verified: no authorized test database or PostgreSQL execution environment established. This does not prove policy expressions or two-user isolation; those behavioral tests remain necessary. No production changes.

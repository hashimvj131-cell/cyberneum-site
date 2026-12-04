# Paddle integration — sandbox only

The project owner reports having a UK company business account. Prefer onboarding the actual UK company if it owns/operates Cyberneum Plus and Paddle accepts it. Verify the company and beneficial owners, legal name and registered address, truthful operating/residence details, and a matching company-owned payout account. UK registration/account details do not by themselves establish tax residency or permission to carry on business from another jurisdiction. Seek qualified cross-border advice before trading. Never send bank details, API secrets, identity documents or company documents to a public repository.

## Catalog
- Product: Cyberneum Plus (digital software subscription, not physical goods or affiliate purchases).
- Intended customer pricing: SAR 10/month. SAR does not appear in the documented Paddle price currency enum as checked Dec 4, 2026. Provisional sandbox catalog: USD 2.67 monthly, one seat, no trial, no overrides. GBP possible; actual commercial price, tax display and FX need approval. Do not claim an exact SAR charge.
- Request low-ticket custom pricing; standard fees are unsuitable for this price point without review.
- Create separate sandbox account, product and recurring price, and test client-side token in Paddle dashboard. Local preview http://127.0.0.1:8095/plus/paddle-test.html accepts test_ client token and pri_ ID only; sandbox SDK loaded on explicit action. No live checkout or membership activation. Use official test cards only.
- Read-only verifier local-ai/paddle_sandbox.py uses environment variable PADDLE_SANDBOX_API_KEY and fixed sandbox API. Example from local-ai: python paddle_sandbox.py --price-id <sandbox-price-id> --currency USD --amount 267. Optional --transaction-id inspects completion. Never paste API secret into checkout or chat. The verifier checks catalog and transaction shape, not refund status, account ownership or entitlement eligibility.
- HMAC signature helper validates the original bytes and 5-second timestamp tolerance; no public webhook endpoint exists. Future hosted implementation needs durable idempotency, ordering, account ownership binding, refunds/cancellation/reconciliation, subscription period and entitlement checks. No client callback can grant access.

## Payout
Paddle supports bank transfer or Payoneer. Prefer the reported UK company business bank account if eligible and held by the contracting company; Wise Business or Payoneer only if the account ownership/type and receiving details are accepted. Configure directly in verified Paddle dashboard, not source code.

## Production gates
Business and identity verification, approval of Cyberneum domain and product, public legal company name, privacy/terms/refund policies, pricing disclosure, real sandbox transaction + webhook test, hosted authenticated backend, data and entitlement security, payout verification, legal/tax review, explicit launch approval. No new live account, catalog, payment, payout or subscription has been created. Moyasar remains an inactive fallback.

## Official references (checked Dec 4, 2026)
https://developer.paddle.com/sdks/sandbox/
https://developer.paddle.com/build/checkout/build-overlay-checkout/
https://developer.paddle.com/api-reference/prices/create-price/
https://developer.paddle.com/webhooks/about/signature-verification/
https://developer.paddle.com/build/go-live-checklist/
https://www.paddle.com/help/start/account-verification/what-is-domain-verification
https://www.paddle.com/help/start/account-verification/what-is-business-verification
https://www.paddle.com/help/manage/get-paid/when-and-how-do-i-get-paid
https://www.paddle.com/pricing

## Sandbox checkout confirmed — 2026-12-04
The owner provided a screenshot of Paddle's successful Test Mode checkout for Cyberneum Ltd, following the default payment link fix. USD 2.67 including VAT was shown before payment. This confirms the browser checkout path, not server-side transaction verification, payout approval or a renewal. No customer email, address or payment details are stored in this record.

## Membership lifecycle prototype
local-ai/membership_sandbox.py implements a private SQLite event ledger and entitlement projection. It verifies raw webhook signatures, deduplicates event IDs, orders subscription snapshots by occurred_at, and requires an independently verified operator binding of subscription, Paddle customer and authenticated user. It grants simulated access only when an active subscription has the configured one-unit USD price, a valid current billing period and a matching completed transaction covering that exact period. Cancellation, pause, past-due, expiry, conflicting snapshots and refund/dispute holds fail closed. Refund holds require manual reconciliation even for partial, historical or rejected adjustments; this intentionally conservative policy needs commercial review. No client callback, email or custom_data is trusted for account ownership. This is an isolated prototype, not a deployed webhook endpoint, production entitlement writer or authentication service. Actual payment amount/discount/refund reconciliation via server-side API, transactional account-to-checkout binding, notification delivery, customer portal, durable hosted DB, monitoring and retention still required. Do not migrate current sandbox purchase to a live account or enable production access.

Provider references: https://developer.paddle.com/build/subscriptions/provision-access-webhooks/ ; https://developer.paddle.com/webhooks/transactions/transaction-completed/ ; https://developer.paddle.com/webhooks/adjustments/adjustment-created/ .

## Hosted sandbox database foundation
Apply backend/schema.sql then backend/billing_sandbox.sql only in a disposable test Supabase database. The CI fixture emulates auth.uid and standard roles in PostgreSQL 16; it is not a real Supabase Auth test. Private order and event tables have no client grants; three trusted service-role-only security-definer RPCs register a server-created checkout transaction, bind its verified customer/subscription and apply reconciled snapshots. The authenticated status RPC derives identity from auth.uid, never a client-selected user ID, and returns only effective sandbox access/reason/expiry. The sandbox does not write public.member_entitlements. One checkout order per user; abandoned checkout replacement and repeat subscriptions need a future reconciliation flow. A late adjustment hold is sticky until explicitly reviewed; no clear-hold API exists yet. Signed event parsing and upstream reconciliation are separate trusted-server duties. The SQL receives normalized verified facts rather than accepting a raw webhook; it does not independently verify the payment provider or create a transaction. Real authentication, hosted API, signed webhook receiver, server-side amount/adjustment reconciliation, secret deployment and payout remain outstanding. Do not connect a live account to these sandbox RPCs.

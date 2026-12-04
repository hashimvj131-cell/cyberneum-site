# External integration readiness — 2026-12-04

## Retailer data permissions
No merchant has provided a documented data agreement or verified feed credentials. Official links and customer/supplier contact channels are not data licenses. Do not enable the collector or publish prices until the permitted scope and approval evidence are recorded privately. Request a feed/API or authorized file transfer; prefer structured product IDs, GTIN, exact pack, region/branch, stock/conditions, channel, price in SAR, observation and expiry timestamps, and source URL. Ask explicitly about commercial display, caching/history, refresh intervals, attribution, rate limits, and termination. No contact has been sent.

| Retailer | Contact route (not an authorization) |
|---|---|
| LuLu | https://gcc.luluhypermarket.com/en-sa/contactus/ |
| Nesto | https://nestooffers.com/ — official offers starting point; business contact route needs confirmation |
| Panda | https://www.panda.sa/en/policies/company-info — request referral to digital partnerships |
| Tamimi | https://corp.tamimimarkets.com/Contact — request digital partnerships, not supplier login |
| Al Othaim | https://www.othaimmarkets.com/ar/contact-us |
| BinDawood | https://www.bindawoodholding.com/contact-us/ |
| Danube | same BinDawood Holding corporate contact |
| Farm Superstores | https://farm.com.sa/en/Contact_Us |

Draft inquiry for each retailer:

Subject: Authorized product and promotional price data partnership — Cyberneum Plus

Dear Digital Partnerships Team,

Cyberneum Plus is developing a Saudi consumer shopping comparison tool, initially focused on the Eastern Province. We would like to discuss permission to display your official product and promotional prices with clear source links and validity periods. Could you refer us to the team responsible for commercial data licensing or approved partner feeds? We are seeking structured product identifiers, pack sizes, region/branch, price, conditions and validity, preferably through an authorized API or regular CSV export. Please advise permitted usage, caching/history, attribution, rate limits, fees, and agreement requirements. We will not activate automated collection or redistribute data until the scope is agreed.

Regards,
Cyberneum Plus project team

## Payments: sandbox only
Candidate provider: Moyasar. Sources: https://moyasar.com/en/solutions/subscriptions-and-saas/ ; https://www.moyasar.com/en/resources/faqs/ ; https://docs.moyasar.com/api/authentication ; https://docs.moyasar.com/api/payments/02-fetch-payment ; https://docs.moyasar.com/getting-started/your-first-payment .
Provider FAQ specifies Saudi commercial registration or freelance license and linked Saudi commercial bank account. Confirm entity eligibility, recurring billing enablement, fees, consent, refund/cancellation, VAT and privacy with provider before launch. Do not assume eligibility or existing account. No secrets in repository or browser.

Read-only verifier local-ai/moyasar_sandbox.py accepts only an environment-supplied test secret, retrieves an existing sandbox transaction from fixed Moyasar endpoint and verifies ID, paid status, SAR 1000 halalas, no refund and expected order metadata. It does not create payment, activate entitlement, handle webhook, or establish recurring mandate. A real sandbox account and known test order/payment are still needed. Production must additionally have authenticated server-side orders, provider-verified event handling, idempotent payment ledger, refund/cancellation reconciliation, explicit recurring authorization, server-only secrets, entitlement expiry, and tested RLS. No live charges.

## Local execution
GitHub Actions runs on hosted runners, not the user's Windows PC. The installed Ollama model and bridge cannot be reached from this session. Keep local model verification separate from mocked bridge tests. Do not expose ports publicly or install a remote-control service. Existing local launcher is ready when the user can run it.

## Verification
First hosted CI run 47329624917: 32 Python tests passed; seven of eight JavaScript suites passed; skills duplicate formatting regression failed. Corrected first-occurrence preservation and second hosted run 47329735457 completed successfully. Payment verifier tests are new and need latest run confirmation. Browser and real local AI/payment/retailer integration remain unverified.

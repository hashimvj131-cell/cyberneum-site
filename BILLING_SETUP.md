# Cyberneum Plus billing setup (Paddle + Vercel)

How it works:

1. A visitor clicks **Subscribe** on `/plus/` and pays through Paddle checkout. Paddle is the Merchant of Record.
2. The page sends the transaction ID to `/api/auth/checkout-complete`. That function confirms the payment with Paddle, records the membership and emails the payer a one-time sign-in link.
3. Paddle also sends webhooks to `/api/paddle-webhook`, which keep membership status current when a subscription renews, fails, pauses or is cancelled.
4. Members sign in with an emailed link (`/api/auth/request-link` → `/api/auth/verify`). There are no passwords. The session is a signed, HttpOnly cookie that lasts 30 days.
5. `/api/portal` opens Paddle's customer portal, where members update their card, download invoices or cancel.

The billing UI only appears when `PADDLE_ENV=production`, or when someone opens `/plus/?billing=test` on a sandbox deployment. Membership is enforced (tools locked for non-members) only when `PADDLE_ENV=production` **and** `PLUS_ENFORCE_MEMBERSHIP=true`. To preview the lock in sandbox, open `/plus/?billing=test&gate=1`.

## 1. Services to connect (one time)

| Service | What it's for | How |
|---|---|---|
| Upstash Redis | Stores members, sign-in links and rate limits | Vercel dashboard → project → **Storage** → **Create** → Upstash for Redis (free tier). Connect it to the project; Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically. |
| Resend | Sends sign-in emails | resend.com → add and verify the domain `cyberneum.space` (it gives you DNS records). Create an API key. |
| Paddle notifications | Webhooks | Paddle → Developer tools → **Notifications** → New destination → URL `https://<your deployment>/api/paddle-webhook`, select the `subscription.*` events. Copy the secret key. |
| Paddle API key | Server calls to Paddle | Paddle → Developer tools → **Authentication** → **API keys** → New API key. Give it permissions for customers, subscriptions, transactions and customer portal sessions. |

## 2. Environment variables (Vercel → project → Settings → Environment Variables)

Set the sandbox values on **Preview** and, later, live values on **Production**.

| Variable | Sandbox (Preview) | Live (Production) | Secret? |
|---|---|---|---|
| `PADDLE_ENV` | `sandbox` | `production` | no |
| `PADDLE_CLIENT_TOKEN` | `test_...` client-side token | `live_...` client-side token | no (public) |
| `PADDLE_PRICE_ID` | `pri_01m90h3qygrxr55p2pzn7h5b41` | live price ID | no |
| `PADDLE_API_KEY` | sandbox API key | live API key | **yes** |
| `PADDLE_WEBHOOK_SECRET` | sandbox notification secret | live notification secret | **yes** |
| `SESSION_SECRET` | random 48+ characters | a different random 48+ characters | **yes** |
| `RESEND_API_KEY` | Resend key | Resend key | **yes** |
| `EMAIL_FROM` | `Cyberneum Plus <plus@cyberneum.space>` | same | no |
| `SITE_URL` | the branch preview URL, e.g. `https://cyberneum-site-git-plus-billing-<team>.vercel.app` | `https://www.cyberneum.space` | no |
| `PLUS_ENFORCE_MEMBERSHIP` | `false` | `false` at launch, `true` when you want tools locked | no |
| `PLUS_PRICE_LABEL` | optional, default `US$2.67 / month (≈ SAR 10)` | same | no |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | added by the Upstash integration | same | **yes** |

Generate `SESSION_SECRET` in PowerShell:
```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

Redeploy after changing variables.

## 3. Sandbox test

1. Open `<preview URL>/plus/?billing=test`.
2. Click **Subscribe** and pay with `4242 4242 4242 4242`, any future expiry date and any CVC, using an email you can read.
3. Check for the sign-in email, open the link and confirm the header shows **Member**.
4. Click **Manage billing or cancel**, cancel in the Paddle portal, and confirm membership ends once Paddle sends `subscription.canceled`. Use Paddle's simulator (Developer tools → Simulations) to test without waiting.
5. Open `/plus/?billing=test&gate=1` signed out to see the members-only lock.

## 4. Going live

1. Finish Paddle live account verification (business, identity, website review). Paddle checks that the site shows pricing, Terms, Privacy and Refund pages; these are in the footer of every page.
2. In the **live** Paddle dashboard, recreate the product and price, the client-side token, the API key, the notification destination (`https://www.cyberneum.space/api/paddle-webhook`), the default payment link (`https://www.cyberneum.space/plus/`), website approval for `cyberneum.space`, the statement descriptor and payout settings.
3. Set the **Production** environment variables above and redeploy.
4. Make a real purchase yourself, then refund it from Paddle.
5. When ready, set `PLUS_ENFORCE_MEMBERSHIP=true` to lock the tools for non-members.

## Tests

```
npm test
```
Runs the API tests with Paddle, Redis and email mocked (`tests/billing.test.js`).

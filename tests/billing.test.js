import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

process.env.KV_REST_API_URL = "https://redis.test";
process.env.KV_REST_API_TOKEN = "t";
process.env.PADDLE_API_KEY = "pdl_test";
process.env.PADDLE_WEBHOOK_SECRET = "whsec";
process.env.PADDLE_PRICE_ID = "pri_plus";
process.env.PADDLE_CLIENT_TOKEN = "test_client";
process.env.SESSION_SECRET = "x".repeat(40);
process.env.RESEND_API_KEY = "re_test";
process.env.SITE_URL = "https://www.cyberneum.space";

// ---- fake services behind global fetch ----
let store, emails, paddleData;
function now() { return Math.floor(Date.now() / 1000); }
beforeEach(() => {
  store = new Map();
  emails = [];
  paddleData = {
    "/customers/ctm_1": { id: "ctm_1", email: "Buyer@Example.com" },
    "/subscriptions/sub_1": sub("active"),
    "/transactions/txn_aaaaaaaaaaaa": { id: "txn_aaaaaaaaaaaa", status: "completed", subscription_id: "sub_1", items: [{ price: { id: "pri_plus" } }] },
    "/customers/ctm_1/portal-sessions": { urls: { general: { overview: "https://portal.test/x" } } }
  };
});
function sub(status, extra = {}) {
  return { id: "sub_1", customer_id: "ctm_1", status, items: [{ price: { id: "pri_plus" } }], current_billing_period: { ends_at: "2027-01-04T00:00:00Z" }, ...extra };
}
globalThis.fetch = async (url, opts = {}) => {
  url = String(url);
  const ok = (data, status = 200) => new Response(JSON.stringify(data), { status });
  if (url === "https://redis.test") {
    const [cmd, key, ...a] = JSON.parse(opts.body);
    const C = cmd.toUpperCase();
    if (C === "GET") return ok({ result: store.get(key) ?? null });
    if (C === "SET") {
      if (a.includes("NX") && store.has(key)) return ok({ result: null });
      store.set(key, a[0]); return ok({ result: "OK" });
    }
    if (C === "GETDEL") { const v = store.get(key) ?? null; store.delete(key); return ok({ result: v }); }
    if (C === "DEL") { store.delete(key); return ok({ result: 1 }); }
    if (C === "INCR") { const n = Number(store.get(key) || 0) + 1; store.set(key, String(n)); return ok({ result: n }); }
    if (C === "EXPIRE") return ok({ result: 1 });
    throw new Error("unexpected redis " + C);
  }
  if (url.startsWith("https://sandbox-api.paddle.com")) {
    const path = url.slice("https://sandbox-api.paddle.com".length);
    if (!(path in paddleData)) return ok({ error: { detail: "not found" } }, 404);
    return ok({ data: paddleData[path] });
  }
  if (url === "https://api.resend.com/emails") { emails.push(JSON.parse(opts.body)); return ok({ id: "e1" }); }
  throw new Error("unexpected fetch " + url);
};

const lib = await import("../api/_lib.js");
const webhook = await import("../api/paddle-webhook.js");
const requestLink = await import("../api/auth/request-link.js");
const checkout = await import("../api/auth/checkout-complete.js");
const verify = await import("../api/auth/verify.js");
const me = await import("../api/me.js");
const portal = await import("../api/portal.js");
const config = await import("../api/config.js");

function signed(body, secret = "whsec", ts = now()) {
  const h = crypto.createHmac("sha256", secret).update(`${ts}:${body}`).digest("hex");
  return `ts=${ts};h1=${h}`;
}
function hook(evt, sig) {
  const body = JSON.stringify(evt);
  return new Request("https://www.cyberneum.space/api/paddle-webhook", { method: "POST", body, headers: { "paddle-signature": sig ?? signed(body) } });
}
const post = (path, body, headers = {}) => new Request("https://www.cyberneum.space" + path, {
  method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "https://www.cyberneum.space", ...headers }
});
const cookieFrom = (res) => res.headers.get("set-cookie").split(";")[0];

test("signature: valid, tampered, wrong secret, stale", () => {
  const body = '{"a":1}';
  assert.equal(lib.verifyPaddleSignature(body, signed(body), "whsec"), true);
  assert.equal(lib.verifyPaddleSignature(body + " ", signed(body), "whsec"), false);
  assert.equal(lib.verifyPaddleSignature(body, signed(body, "other"), "whsec"), false);
  assert.equal(lib.verifyPaddleSignature(body, signed(body, "whsec", now() - 3600), "whsec"), false);
  assert.equal(lib.verifyPaddleSignature(body, null, "whsec"), false);
});

test("session tokens: round trip, tamper, expiry", () => {
  const s = "y".repeat(40);
  const tok = lib.createSessionToken("a@b.co", s, Date.now());
  assert.equal(lib.readSessionToken(tok, s), "a@b.co");
  assert.equal(lib.readSessionToken(tok + "x", s), null);
  assert.equal(lib.readSessionToken(tok, "z".repeat(40)), null);
  assert.equal(lib.readSessionToken(tok, s, Date.now() + 31 * 864e5), null);
});

test("webhook rejects bad signature", async () => {
  const res = await webhook.POST(hook({ event_type: "subscription.created", data: sub("active") }, "ts=1;h1=00"));
  assert.equal(res.status, 401);
});

test("webhook creates member, dedupes, ignores older events, cancels", async () => {
  const evt = { event_id: "evt_1", event_type: "subscription.created", occurred_at: "2026-12-04T10:00:00Z", data: sub("active") };
  assert.equal((await webhook.POST(hook(evt))).status, 200);
  let m = JSON.parse(store.get("plus:member:buyer@example.com"));
  assert.equal(m.status, "active");
  assert.equal(m.subscriptionId, "sub_1");

  // duplicate delivery
  const dup = await (await webhook.POST(hook(evt))).json();
  assert.equal(dup.duplicate, true);

  // cancel arrives
  await webhook.POST(hook({ event_id: "evt_3", event_type: "subscription.canceled", occurred_at: "2026-12-05T10:00:00Z", data: sub("canceled") }));
  // an older "active" update arrives late and must not resurrect it
  await webhook.POST(hook({ event_id: "evt_2", event_type: "subscription.updated", occurred_at: "2026-12-04T11:00:00Z", data: sub("active") }));
  m = JSON.parse(store.get("plus:member:buyer@example.com"));
  assert.equal(m.status, "canceled");
});

test("webhook ignores other products", async () => {
  const other = sub("active", { id: "sub_9", items: [{ price: { id: "pri_other" } }] });
  await webhook.POST(hook({ event_id: "evt_9", event_type: "subscription.created", occurred_at: "2026-12-04T10:00:00Z", data: other }));
  assert.equal(store.get("plus:member:buyer@example.com"), undefined);
});

test("request-link emails active members only, same response for everyone", async () => {
  const a = await requestLink.POST(post("/api/auth/request-link", { email: "nobody@example.com" }));
  assert.equal(a.status, 200);
  assert.equal(emails.length, 0);

  await webhook.POST(hook({ event_id: "evt_1", event_type: "subscription.created", occurred_at: "2026-12-04T10:00:00Z", data: sub("active") }));
  const b = await requestLink.POST(post("/api/auth/request-link", { email: " BUYER@example.com " }));
  assert.deepEqual(await a.json(), await b.json());
  assert.equal(emails.length, 1);
  assert.match(emails[0].text, /https:\/\/www\.cyberneum\.space\/api\/auth\/verify\?token=/);
});

test("request-link: cross-site origin blocked, bad email rejected, rate limited", async () => {
  assert.equal((await requestLink.POST(post("/api/auth/request-link", { email: "a@b.co" }, { origin: "https://evil.example" }))).status, 403);
  assert.equal((await requestLink.POST(post("/api/auth/request-link", { email: "nope" }))).status, 400);
  let last;
  for (let i = 0; i < 6; i++) last = await requestLink.POST(post("/api/auth/request-link", { email: "x@example.com" }));
  assert.equal(last.status, 429);
});

test("full flow: checkout -> email link -> verify -> me -> portal; link is single use", async () => {
  const r = await checkout.POST(post("/api/auth/checkout-complete", { transactionId: "txn_aaaaaaaaaaaa" }));
  assert.equal(r.status, 200);
  assert.equal(emails.length, 1);
  // second call for the same transaction doesn't send another email
  await checkout.POST(post("/api/auth/checkout-complete", { transactionId: "txn_aaaaaaaaaaaa" }));
  assert.equal(emails.length, 1);

  const link = emails[0].text.match(/https:\/\/\S+/)[0];
  const token = new URL(link).searchParams.get("token");
  // opening the link (or a mail scanner prefetching it) does not use the token
  const page = await verify.GET(new Request(link));
  assert.equal(page.status, 200);
  assert.match(await page.text(), new RegExp(`value="${token}"`));
  await verify.GET(new Request(link));
  const submit = () => verify.POST(new Request("https://www.cyberneum.space/api/auth/verify", {
    method: "POST", body: new URLSearchParams({ token }), headers: { origin: "https://www.cyberneum.space" }
  }));
  const v = await submit();
  assert.equal(v.status, 303);
  assert.equal(v.headers.get("location"), "https://www.cyberneum.space/plus/?signin=ok");
  const cookie = cookieFrom(v);
  assert.match(v.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/);

  const again = await submit();
  assert.equal(again.headers.get("location"), "https://www.cyberneum.space/plus/?signin=expired");

  const who = await (await me.GET(new Request("https://www.cyberneum.space/api/me", { headers: { cookie } }))).json();
  assert.equal(who.member, true);
  assert.equal(who.email, "buyer@example.com");

  const p = await (await portal.POST(post("/api/portal", {}, { cookie }))).json();
  assert.equal(p.url, "https://portal.test/x");

  // after cancellation the same session is no longer a member
  await webhook.POST(hook({ event_id: "evt_c", event_type: "subscription.canceled", occurred_at: "2099-01-01T00:00:00Z", data: sub("canceled") }));
  const after = await (await me.GET(new Request("https://www.cyberneum.space/api/me", { headers: { cookie } }))).json();
  assert.equal(after.member, false);
});

test("checkout-complete: unpaid or malformed transactions don't activate", async () => {
  paddleData["/transactions/txn_bbbbbbbbbbbb"] = { id: "txn_bbbbbbbbbbbb", status: "ready", subscription_id: null, items: [] };
  const r = await checkout.POST(post("/api/auth/checkout-complete", { transactionId: "txn_bbbbbbbbbbbb" }));
  assert.equal(r.status, 202);
  assert.equal((await checkout.POST(post("/api/auth/checkout-complete", { transactionId: "../customers" }))).status, 400);
  assert.equal(emails.length, 0);
});

test("verify POST from another site is refused", async () => {
  const r = await verify.POST(new Request("https://www.cyberneum.space/api/auth/verify", {
    method: "POST", body: new URLSearchParams({ token: "a".repeat(43) }), headers: { origin: "https://evil.example" }
  }));
  assert.equal(r.status, 403);
});

test("me without cookie; forged cookie", async () => {
  assert.deepEqual(await (await me.GET(new Request("https://x/api/me"))).json(), { signedIn: false, member: false });
  const forged = lib.createSessionToken("buyer@example.com", "w".repeat(40));
  const r = await (await me.GET(new Request("https://x/api/me", { headers: { cookie: `cplus_session=${forged}` } }))).json();
  assert.equal(r.signedIn, false);
});

test("config exposes only public values; enforcement off in sandbox", async () => {
  process.env.PLUS_ENFORCE_MEMBERSHIP = "true";
  const c = await (await config.GET()).json();
  assert.equal(c.environment, "sandbox");
  assert.equal(c.enforceMembership, false);
  assert.equal(c.configured, true);
  assert.equal(JSON.stringify(c).includes("pdl_test"), false);
  assert.equal(JSON.stringify(c).includes("whsec"), false);
});

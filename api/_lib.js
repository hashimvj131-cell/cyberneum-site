// Shared helpers for Cyberneum Plus billing functions (Vercel, Node runtime).
// Files starting with "_" inside /api are not deployed as endpoints.
import crypto from "node:crypto";

// ---------- config ----------
export function env(name, fallback) {
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
}

export function paddleEnv() {
  return env("PADDLE_ENV", "sandbox") === "production" ? "production" : "sandbox";
}

export function paddleApiBase() {
  return paddleEnv() === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
}

export function siteUrl() {
  return env("SITE_URL", "https://www.cyberneum.space").replace(/\/+$/, "");
}

// Statuses that grant access. past_due keeps access while Paddle retries the payment.
export const ACTIVE_STATUSES = new Set(["active", "trialing", "past_due"]);

// ---------- responses ----------
export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

export function sameOrigin(request) {
  // CSRF guard for state-changing POSTs from the browser.
  const origin = request.headers.get("origin");
  if (!origin) return true; // non-browser clients
  try {
    const o = new URL(origin);
    const allowed = new URL(siteUrl());
    const host = request.headers.get("host");
    return o.host === allowed.host || (host && o.host === host);
  } catch {
    return false;
  }
}

export function clientIp(request) {
  return (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
}

export function normEmail(e) {
  return typeof e === "string" ? e.trim().toLowerCase() : "";
}

export function validEmail(e) {
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

// ---------- Redis (Upstash REST, as provisioned by Vercel Marketplace) ----------
function redisCreds() {
  const url = env("KV_REST_API_URL", env("UPSTASH_REDIS_REST_URL"));
  const token = env("KV_REST_API_TOKEN", env("UPSTASH_REDIS_REST_TOKEN"));
  if (!url || !token) throw new Error("Redis is not configured");
  return { url: url.replace(/\/+$/, ""), token };
}

export async function redis(...command) {
  const { url, token } = redisCreds();
  const res = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(command)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`Redis error: ${data.error || res.status}`);
  return data.result;
}

export async function getJson(key) {
  const v = await redis("GET", key);
  return v ? JSON.parse(v) : null;
}

export async function setJson(key, value, ttlSeconds) {
  const args = ["SET", key, JSON.stringify(value)];
  if (ttlSeconds) args.push("EX", String(ttlSeconds));
  return redis(...args);
}

// Returns true while under the limit.
export async function rateLimit(key, limit, windowSeconds) {
  const n = await redis("INCR", key);
  if (n === 1) await redis("EXPIRE", key, String(windowSeconds));
  return n <= limit;
}

// ---------- members ----------
export const memberKey = (email) => `plus:member:${email}`;
export const subKey = (subId) => `plus:sub:${subId}`;

export function isActiveMember(m) {
  return !!m && ACTIVE_STATUSES.has(m.status);
}

export async function getMember(email) {
  return email ? getJson(memberKey(email)) : null;
}

// Upsert a member from a Paddle subscription object. Ignores events older than what we have.
export async function upsertFromSubscription(sub, occurredAt) {
  if (!sub || !sub.id || !sub.customer_id) return null;
  const priceId = env("PADDLE_PRICE_ID");
  const items = Array.isArray(sub.items) ? sub.items : [];
  if (priceId && items.length && !items.some((i) => i.price && i.price.id === priceId)) {
    return null; // a subscription for some other product
  }

  let email = await redis("GET", subKey(sub.id));
  if (!email) {
    const customer = await paddle(`/customers/${encodeURIComponent(sub.customer_id)}`);
    email = normEmail(customer && customer.email);
  }
  if (!email) return null;

  const existing = await getMember(email);
  const at = occurredAt || sub.updated_at || new Date().toISOString();
  if (existing && existing.subscriptionId === sub.id && existing.lastEventAt && existing.lastEventAt > at) {
    return existing; // out-of-order older event
  }

  const member = {
    email,
    customerId: sub.customer_id,
    subscriptionId: sub.id,
    status: sub.status,
    periodEndsAt: (sub.current_billing_period && sub.current_billing_period.ends_at) || null,
    scheduledChange: sub.scheduled_change ? sub.scheduled_change.action : null,
    lastEventAt: at,
    updatedAt: new Date().toISOString()
  };
  // If this email already has a different, still-active subscription, don't overwrite it with an inactive one.
  if (existing && existing.subscriptionId !== sub.id && isActiveMember(existing) && !isActiveMember(member)) {
    await redis("SET", subKey(sub.id), email);
    return existing;
  }
  await setJson(memberKey(email), member);
  await redis("SET", subKey(sub.id), email);
  return member;
}

// ---------- Paddle API ----------
export async function paddle(path, options = {}) {
  const key = env("PADDLE_API_KEY");
  if (!key) throw new Error("PADDLE_API_KEY is not configured");
  const res = await fetch(paddleApiBase() + path, {
    method: options.method || "GET",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Paddle API ${res.status}: ${(data.error && data.error.detail) || "error"}`);
  return data.data;
}

// Paddle-Signature: ts=1671552777;h1=<hex hmac-sha256 of "ts:rawBody">
export function verifyPaddleSignature(rawBody, header, secret, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    header.split(";").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    })
  );
  const ts = Number(parts.ts);
  const sigs = header
    .split(";")
    .map((p) => p.trim())
    .filter((p) => p.startsWith("h1="))
    .map((p) => p.slice(3));
  if (!ts || !sigs.length) return false;
  if (Math.abs(nowSeconds - ts) > toleranceSeconds) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${parts.ts}:${rawBody}`).digest("hex");
  const exp = Buffer.from(expected, "hex");
  return sigs.some((s) => {
    const got = Buffer.from(s, "hex");
    return got.length === exp.length && crypto.timingSafeEqual(got, exp);
  });
}

// ---------- sessions ----------
export const SESSION_COOKIE = "cplus_session";
const SESSION_DAYS = 30;

function sessionSecret() {
  const s = env("SESSION_SECRET");
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return s;
}

function sign(payload, secret) {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionToken(email, secret = sessionSecret(), now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ e: email, exp: now + SESSION_DAYS * 864e5 })).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function readSessionToken(token, secret = sessionSecret(), now = Date.now()) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = sign(payload, secret);
  const a = Buffer.from(sig || ""), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.e || !data.exp || data.exp < now) return null;
    return data.e;
  } catch {
    return null;
  }
}

export function getCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

export function sessionCookie(token) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function sessionEmail(request) {
  return readSessionToken(getCookie(request, SESSION_COOKIE));
}

// ---------- magic links ----------
export const LINK_TTL_SECONDS = 15 * 60;
export const tokenHash = (t) => crypto.createHash("sha256").update(t).digest("hex");

export async function issueMagicLink(email) {
  const token = crypto.randomBytes(32).toString("base64url");
  await redis("SET", `plus:link:${tokenHash(token)}`, email, "EX", String(LINK_TTL_SECONDS));
  return `${siteUrl()}/api/auth/verify?token=${token}`;
}

export async function consumeMagicLink(token) {
  if (!token || token.length > 100) return null;
  return redis("GETDEL", `plus:link:${tokenHash(token)}`);
}

// ---------- email (Resend) ----------
export async function sendSignInEmail(email, link) {
  const key = env("RESEND_API_KEY");
  const from = env("EMAIL_FROM", "Cyberneum Plus <plus@cyberneum.space>");
  if (!key) throw new Error("RESEND_API_KEY is not configured");
  const text = `Sign in to Cyberneum Plus:\n\n${link}\n\nThis link works once and expires in 15 minutes. If you didn't ask for it, you can ignore this email.\n\nتسجيل الدخول إلى Cyberneum Plus: افتح الرابط أعلاه. ينتهي خلال 15 دقيقة.`;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;color:#162c29">
<h2 style="margin:0 0 12px">Sign in to Cyberneum Plus</h2>
<p>Tap the button to sign in on this device.</p>
<p><a href="${link}" style="display:inline-block;background:#14674d;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:600">Sign in</a></p>
<p style="font-size:13px;color:#526c63">This link works once and expires in 15 minutes. If you didn't ask for it, ignore this email.</p>
<p dir="rtl" style="font-size:13px;color:#526c63">اضغط الزر لتسجيل الدخول. ينتهي الرابط خلال 15 دقيقة.</p>
</div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to: [email], subject: "Your Cyberneum Plus sign-in link", text, html })
  });
  if (!res.ok) throw new Error(`Email send failed: ${res.status}`);
}

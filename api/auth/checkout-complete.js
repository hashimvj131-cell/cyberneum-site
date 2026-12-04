// POST {transactionId} right after Paddle checkout completes.
// Verifies the transaction with Paddle server-side, activates the membership
// (without waiting for the webhook) and emails the payer a sign-in link.
import {
  clientIp, env, issueMagicLink, json, paddle, rateLimit, sameOrigin,
  sendSignInEmail, upsertFromSubscription, isActiveMember, redis
} from "../_lib.js";

export async function POST(request) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  let body = {};
  try { body = await request.json(); } catch {}
  const txnId = typeof body.transactionId === "string" ? body.transactionId.trim() : "";
  if (!/^txn_[a-z0-9]{10,40}$/.test(txnId)) return json({ error: "invalid transaction" }, 400);
  if (!(await rateLimit(`plus:rl:txn:${clientIp(request)}`, 10, 3600))) return json({ error: "Too many requests." }, 429);

  const txn = await paddle(`/transactions/${txnId}`);
  if (!txn || !["completed", "paid"].includes(txn.status) || !txn.subscription_id) {
    return json({ ok: false, pending: true, message: "Payment is still processing. Check your email shortly." }, 202);
  }
  const priceId = env("PADDLE_PRICE_ID");
  if (priceId && !(txn.items || []).some((i) => i.price && i.price.id === priceId)) {
    return json({ error: "not a Cyberneum Plus purchase" }, 400);
  }

  const sub = await paddle(`/subscriptions/${txn.subscription_id}`);
  const member = await upsertFromSubscription(sub);
  if (!isActiveMember(member)) {
    return json({ ok: false, pending: true, message: "Payment is still processing. Check your email shortly." }, 202);
  }

  // One link per transaction, so a leaked transaction ID can't be used to spam the payer.
  const first = (await redis("SET", `plus:txnlink:${txnId}`, "1", "NX", "EX", "86400")) !== null;
  if (first) await sendSignInEmail(member.email, await issueMagicLink(member.email));
  return json({ ok: true, message: `Membership active. We've emailed a sign-in link to ${mask(member.email)}.` });
}

function mask(email) {
  const [u, d] = email.split("@");
  return `${u.slice(0, 2)}${"*".repeat(Math.max(1, u.length - 2))}@${d}`;
}

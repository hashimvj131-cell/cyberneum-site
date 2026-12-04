// Paddle Billing webhook: keeps member status in sync with subscriptions.
// Paddle > Developer tools > Notifications > destination URL: https://www.cyberneum.space/api/paddle-webhook
import { env, json, redis, upsertFromSubscription, verifyPaddleSignature } from "./_lib.js";

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.created",
  "subscription.activated",
  "subscription.updated",
  "subscription.trialing",
  "subscription.past_due",
  "subscription.paused",
  "subscription.resumed",
  "subscription.canceled"
]);

export async function POST(request) {
  const raw = await request.text();
  if (!verifyPaddleSignature(raw, request.headers.get("paddle-signature"), env("PADDLE_WEBHOOK_SECRET"))) {
    return json({ error: "invalid signature" }, 401);
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  if (!SUBSCRIPTION_EVENTS.has(event.event_type)) return json({ ok: true, ignored: event.event_type });

  // Idempotency: Paddle retries deliveries; process each event once.
  if (event.event_id) {
    const fresh = await redis("SET", `plus:evt:${event.event_id}`, "1", "NX", "EX", "604800");
    if (fresh === null) return json({ ok: true, duplicate: true });
  }

  try {
    await upsertFromSubscription(event.data, event.occurred_at);
  } catch (err) {
    // Let Paddle retry later.
    if (event.event_id) await redis("DEL", `plus:evt:${event.event_id}`).catch(() => {});
    console.error("webhook processing failed", err);
    return json({ error: "processing failed" }, 500);
  }
  return json({ ok: true });
}

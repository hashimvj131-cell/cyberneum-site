// POST -> Paddle customer portal link (update card, see invoices, cancel).
import { getMember, json, paddle, sameOrigin, sessionEmail } from "./_lib.js";

export async function POST(request) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  const email = sessionEmail(request);
  if (!email) return json({ error: "Sign in first." }, 401);
  const m = await getMember(email);
  if (!m || !m.customerId) return json({ error: "No subscription found." }, 404);
  const session = await paddle(`/customers/${m.customerId}/portal-sessions`, {
    method: "POST",
    body: m.subscriptionId ? { subscription_ids: [m.subscriptionId] } : {}
  });
  return json({ url: session && session.urls && session.urls.general && session.urls.general.overview });
}

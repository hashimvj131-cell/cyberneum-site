import { clearSessionCookie, json, sameOrigin } from "./_lib.js";

export function POST(request) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  return json({ ok: true }, 200, { "set-cookie": clearSessionCookie() });
}

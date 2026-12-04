// Emailed sign-in link.
// GET shows a confirm button (email scanners that pre-open links must not use up the one-time token).
// POST consumes the token, sets the session cookie and returns to /plus/.
import { sameOrigin, consumeMagicLink, createSessionToken, getMember, isActiveMember, sessionCookie, siteUrl } from "../_lib.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function GET(request) {
  const token = new URL(request.url).searchParams.get("token") || "";
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return Response.redirect(`${siteUrl()}/plus/?signin=expired`, 303);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Sign in · Cyberneum Plus</title>
<style>body{font-family:Inter,system-ui,sans-serif;background:#f4f7f5;color:#162c29;display:grid;place-items:center;min-height:100vh;margin:0}
main{background:#fff;border:1px solid #d9e4de;border-radius:14px;padding:32px;max-width:380px;text-align:center}
button{font:inherit;background:#14674d;color:#fff;border:0;border-radius:8px;padding:12px 22px;font-weight:650;cursor:pointer}</style></head>
<body><main><h1 style="margin-top:0">Cyberneum Plus</h1><p>Sign in on this device?</p><p dir="rtl" lang="ar">تسجيل الدخول على هذا الجهاز؟</p>
<form method="post" action="/api/auth/verify"><input type="hidden" name="token" value="${esc(token)}"><button>Sign in · تسجيل الدخول</button></form></main></body></html>`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-frame-options": "DENY"
    }
  });
}

export async function POST(request) {
  if (!sameOrigin(request)) return new Response("Forbidden", { status: 403 });
  let token = "";
  try {
    const form = await request.formData();
    token = String(form.get("token") || "");
  } catch {}
  const email = await consumeMagicLink(token);
  const member = email ? await getMember(email) : null;
  if (!email || !isActiveMember(member)) {
    return Response.redirect(`${siteUrl()}/plus/?signin=expired`, 303);
  }
  return new Response(null, {
    status: 303,
    headers: {
      location: `${siteUrl()}/plus/?signin=ok`,
      "set-cookie": sessionCookie(createSessionToken(email)),
      "cache-control": "no-store"
    }
  });
}

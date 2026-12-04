// POST {email} -> emails a one-time sign-in link if that email has an active membership.
// The response is the same either way, so it can't be used to check who is a member.
import {
  clientIp, getMember, isActiveMember, issueMagicLink, json, normEmail,
  rateLimit, sameOrigin, sendSignInEmail, validEmail
} from "../_lib.js";

const GENERIC = { ok: true, message: "If that email has an active Cyberneum Plus membership, a sign-in link is on its way." };

export async function POST(request) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  let body = {};
  try { body = await request.json(); } catch {}
  const email = normEmail(body.email);
  if (!validEmail(email)) return json({ error: "Enter a valid email address." }, 400);

  if (!(await rateLimit(`plus:rl:ip:${clientIp(request)}`, 20, 3600)) ||
      !(await rateLimit(`plus:rl:email:${email}`, 5, 3600))) {
    return json({ error: "Too many requests. Try again later." }, 429);
  }

  const member = await getMember(email);
  if (isActiveMember(member)) {
    const link = await issueMagicLink(email);
    await sendSignInEmail(email, link);
  }
  return json(GENERIC);
}

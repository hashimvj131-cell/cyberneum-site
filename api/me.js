// GET -> current membership for the signed-in browser.
import { getMember, isActiveMember, json, sessionEmail } from "./_lib.js";

export async function GET(request) {
  const email = sessionEmail(request);
  if (!email) return json({ signedIn: false, member: false });
  const m = await getMember(email);
  return json({
    signedIn: true,
    email,
    member: isActiveMember(m),
    status: m ? m.status : "none",
    periodEndsAt: m ? m.periodEndsAt : null,
    cancelScheduled: !!(m && m.scheduledChange === "cancel")
  });
}

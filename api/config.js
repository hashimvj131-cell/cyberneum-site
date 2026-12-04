// Public billing config for the /plus/ page. Only public values (client-side token, price ID).
import { env, json, paddleEnv } from "./_lib.js";

export function GET() {
  const environment = paddleEnv();
  const clientToken = env("PADDLE_CLIENT_TOKEN", "");
  const priceId = env("PADDLE_PRICE_ID", "");
  return json(
    {
      environment,
      clientToken,
      priceId,
      configured: Boolean(clientToken && priceId),
      // Membership is only enforced in production when explicitly switched on.
      enforceMembership: environment === "production" && env("PLUS_ENFORCE_MEMBERSHIP", "false") === "true",
      priceLabel: env("PLUS_PRICE_LABEL", "US$2.67 / month (≈ SAR 10)")
    },
    200,
    { "cache-control": "public, max-age=60" }
  );
}

// Optional Cloudflare Turnstile verification. Active only when TURNSTILE_SECRET_KEY
// is set. The browser sends the widget token in the `x-turnstile-token` header
// (or `turnstile_token` in the JSON body).

import { env } from "./env.ts";

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function turnstileEnabled(): boolean {
  return Boolean(env("TURNSTILE_SECRET_KEY"));
}

export async function verifyTurnstile(token: string | null | undefined, ip: string | null, fetcher: typeof fetch = fetch): Promise<boolean> {
  const secret = env("TURNSTILE_SECRET_KEY");
  if (!secret) return true;
  if (!token || token.length > 2048) return false;
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  try {
    const res = await fetcher(SITEVERIFY, { method: "POST", body: form, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return false;
    const data = await res.json() as { success?: boolean; hostname?: string };
    if (!data.success) return false;
    const expected = env("TURNSTILE_EXPECTED_HOSTNAME");
    return !expected || data.hostname === expected;
  } catch {
    return false;
  }
}

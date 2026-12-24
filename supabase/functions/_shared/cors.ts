// CORS allow-list: the GitHub Pages origin plus localhost for development.
// Extra origins can be added with ALLOWED_ORIGINS (comma separated, exact match).

import { env, envBool } from "./env.ts";

export const PAGES_ORIGIN = "https://dhayanithi-545.github.io";
const LOCAL_RE = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/;

export function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  if (origin === PAGES_ORIGIN) return true;
  if (envBool("ALLOW_LOCALHOST", true) && LOCAL_RE.test(origin)) return true;
  const extra = (env("ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return extra.includes(origin);
}

export const ALLOWED_HEADERS = [
  "authorization",
  "apikey",
  "content-type",
  "x-client-info",
  "x-turnstile-token",
  "x-request-id",
].join(", ");

export function corsHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": ALLOWED_HEADERS,
    "Access-Control-Expose-Headers": "retry-after, x-request-id, x-ratelimit-remaining",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (origin && isAllowedOrigin(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

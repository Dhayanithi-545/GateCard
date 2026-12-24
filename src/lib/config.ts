// Public build-time configuration. Every value here ships to the browser.
const env = import.meta.env;

export const SUPABASE_URL: string = (env.PUBLIC_SUPABASE_URL ?? '').trim();
/** New publishable key (sb_publishable_...), or the legacy anon key as a fallback. Never the secret key. */
export const SUPABASE_KEY: string = ((env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.PUBLIC_SUPABASE_ANON_KEY) ?? '').trim();
export const SUPABASE_CONFIGURED = /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$|^https:\/\/[^/]+$/.test(SUPABASE_URL) && SUPABASE_KEY.length > 20 && !SUPABASE_KEY.startsWith('sb_secret_');

export const SUBMIT_REPO: string = (env.PUBLIC_SUBMIT_REPO ?? 'Dhayanithi-545/GateCard').trim();
export const SUBMIT_ENABLED = /^[\w.-]+\/[\w.-]+$/.test(SUBMIT_REPO);

export const BASE: string = env.BASE_URL ?? '/';
/** Prefix an internal path with the deploy base (e.g. /GateCard/). */
export function href(path = ''): string {
  const b = BASE.endsWith('/') ? BASE : `${BASE}/`;
  return b + path.replace(/^\//, '');
}

export const SITE_NAME = 'GateCard';
export const SITE_TAGLINE = "The Internet of Things That Don't Exist";

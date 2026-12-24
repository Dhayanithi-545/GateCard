// Small helpers shared by the header account menu, the account page and
// "Sign in" prompts across the app.

/** The base path, e.g. "/GateCard/". */
export function basePath(): string {
  return (typeof document !== 'undefined' && document.body?.dataset.base) || '/';
}

/**
 * Sanitise a "next" return path: same-origin, inside the site base, no
 * protocol-relative or scripted URLs. Falls back to the studio.
 */
export function safeNext(raw: string | null | undefined, base = basePath()): string {
  const fallback = `${base}studio/`;
  if (!raw || typeof raw !== 'string' || raw.length > 500) return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  if (!raw.startsWith(base)) return fallback;
  if (raw.startsWith(`${base}account`)) return fallback;
  return raw;
}

/** Link to the account page that brings the visitor back here afterwards. */
export function signInHref(next?: string): string {
  const base = basePath();
  const here = next ?? (typeof location !== 'undefined' ? location.pathname + location.search + location.hash : base);
  return `${base}account/?next=${encodeURIComponent(safeNext(here, base))}`;
}

/** Absolute URL Supabase should redirect to after sign-in. Must be inside the allowed Redirect URLs. */
export function redirectUrl(next: string): string {
  return new URL(safeNext(next), location.origin).toString();
}

/** Turn provider errors into plain words. */
export function plainAuthError(e: unknown): string {
  const m = String((e as Error)?.message ?? e ?? '').toLowerCase();
  if (/rate|too many|security purposes/.test(m)) return 'Too many sign-in emails were sent recently. Wait a minute and try again.';
  if (/invalid.*email|email.*invalid|valid email/.test(m)) return 'That email address does not look right. Check it and try again.';
  if (/signups? not allowed|disabled/.test(m)) return 'Sign-in by this method is switched off on this site.';
  if (/provider.*not.*enabled|unsupported provider/.test(m)) return 'GitHub sign-in is not switched on yet. Use the email link instead.';
  if (/network|fetch|failed to fetch|timeout/.test(m)) return 'Could not reach the account service. Check your connection and try again.';
  return 'Something went wrong while signing in. Please try again.';
}

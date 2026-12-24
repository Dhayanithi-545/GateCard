import { SUPABASE_CONFIGURED, SUPABASE_KEY, SUPABASE_URL } from './config';

/**
 * Optional AI features through the gatecard-ai Supabase Edge Function.
 * Contract: docs/AI_GATEWAY.md section 3.2.
 *   success: { ok: true, data: { task, result }, meta: { ai_generated, label, disclaimer, ... } }
 *   error:   { ok: false, error: { code, message, retry_after_s? } }
 * Every AI output is shown as an AI suggestion, never written into the
 * evidence ledger as referenced, and all features hide when the gateway is
 * unavailable (network error, 404, 5xx, not_configured, upstream_unavailable).
 */
export type AiTask = 'draft-invention' | 'gate-precheck' | 'explain-like-10' | 'quiz' | 'suggest-relatives';

export const AI_ENDPOINT = SUPABASE_CONFIGURED ? `${SUPABASE_URL}/functions/v1/gatecard-ai` : '';
export const AI_LABEL = 'AI suggestion, not verified';
export const AI_DISCLAIMER = 'AI-generated suggestion. It can be wrong: verify before relying on it.';

export interface AiMeta { ai_generated?: boolean; label?: string; disclaimer?: string; provider?: string; model?: string; cached?: boolean; request_id?: string }
export interface AiOk<T> { result: T; meta: AiMeta }

export class AiError extends Error {
  constructor(message: string, readonly code: string, readonly unavailable: boolean, readonly retryAfter?: number) { super(message); }
}

let availability: Promise<boolean> | null = null;
const markUnavailable = () => { availability = Promise.resolve(false); try { sessionStorage.setItem('gc-ai', '0'); } catch { /* ignore */ } };

/** Health check (GET, no quota spent) once per session decides whether AI buttons appear. */
export function aiAvailable(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!AI_ENDPOINT) return Promise.resolve(false);
  if (availability) return availability;
  availability = (async () => {
    try {
      const cached = sessionStorage.getItem('gc-ai');
      if (cached) return cached === '1';
    } catch { /* ignore */ }
    let ok = false;
    try {
      const res = await fetchImpl(AI_ENDPOINT, { method: 'GET', credentials: 'omit', signal: AbortSignal.timeout(5000) });
      const j = await res.json().catch(() => null);
      ok = res.ok && !!j && j.ok === true;
    } catch {
      ok = false;
    }
    try { sessionStorage.setItem('gc-ai', ok ? '1' : '0'); } catch { /* ignore */ }
    return ok;
  })();
  return availability;
}

/** Interpret a gateway response. Exported for tests. */
export function interpret<T>(status: number, json: unknown): AiOk<T> {
  const j = json as { ok?: boolean; data?: { result?: T }; meta?: AiMeta; error?: { code?: string; message?: string; retry_after_s?: number } } | null;
  if (j?.ok === true && j.data && j.data.result !== undefined) return { result: j.data.result, meta: j.meta ?? {} };
  const code = j?.error?.code ?? `http_${status}`;
  const unavailable = status === 404 || status >= 500 || code === 'not_configured' || code === 'upstream_unavailable';
  if (code === 'rate_limited') {
    const s = j?.error?.retry_after_s;
    throw new AiError(`The AI helper is busy. Try again in ${s ?? 'a few'} seconds.`, code, false, s);
  }
  const msg = unavailable ? 'The AI helper is unavailable right now. Everything else still works.' : (j?.error?.message?.slice(0, 200) || 'The AI helper could not answer that.');
  throw new AiError(msg, code, unavailable, j?.error?.retry_after_s);
}

export async function callAi<T = unknown>(task: AiTask, input: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<AiOk<T>> {
  if (!AI_ENDPOINT) throw new AiError('AI is not configured.', 'not_configured', true);
  const body = JSON.stringify({ task, input });
  if (body.length > 30000) throw new AiError('That is too much text to send.', 'payload_too_large', false);
  let res: Response;
  try {
    res = await fetchImpl(AI_ENDPOINT, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY }, body, signal: AbortSignal.timeout(45000) });
  } catch {
    markUnavailable();
    throw new AiError('The AI helper is unreachable. Everything else still works.', 'network', true);
  }
  const json = await res.json().catch(() => null);
  try {
    return interpret<T>(res.status, json);
  } catch (e) {
    if (e instanceof AiError && e.unavailable) markUnavailable();
    throw e;
  }
}

export const s = (v: unknown, max = 2000): string => (typeof v === 'string' ? v.slice(0, max) : '');
export const sArr = (v: unknown, n = 10, max = 200): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, n).map((x) => x.slice(0, max)) : []);

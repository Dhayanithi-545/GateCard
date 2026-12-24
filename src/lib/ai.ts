import { SUPABASE_CONFIGURED, SUPABASE_KEY, SUPABASE_URL } from './config';

/**
 * Optional AI features through the GateCard Supabase Edge Function
 * (supabase/functions/gatecard-ai). Every AI output is shown as
 * "AI suggestion, not verified" and is never written into the evidence
 * ledger as a referenced claim. Hidden entirely when the endpoint is absent.
 */
export type AiTask = 'draft-invention' | 'gate-precheck' | 'explain-like-10' | 'quiz' | 'suggest-relatives';

export const AI_ENDPOINT = SUPABASE_CONFIGURED ? `${SUPABASE_URL}/functions/v1/gatecard-ai` : '';
export const AI_LABEL = 'AI suggestion, not verified';

let availability: Promise<boolean> | null = null;

/** One cheap preflight per session decides whether AI buttons appear. */
export function aiAvailable(): Promise<boolean> {
  if (!AI_ENDPOINT) return Promise.resolve(false);
  if (availability) return availability;
  availability = (async () => {
    try {
      const cached = sessionStorage.getItem('gc-ai');
      if (cached) return cached === '1';
    } catch { /* ignore */ }
    let ok = false;
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 5000);
      const res = await fetch(AI_ENDPOINT, { method: 'OPTIONS', signal: ctl.signal, credentials: 'omit' });
      clearTimeout(t);
      ok = res.ok;
    } catch {
      ok = false;
    }
    try { sessionStorage.setItem('gc-ai', ok ? '1' : '0'); } catch { /* ignore */ }
    return ok;
  })();
  return availability;
}

export class AiError extends Error {}

export async function callAi<T = unknown>(task: AiTask, input: unknown): Promise<T> {
  if (!AI_ENDPOINT) throw new AiError('AI is not configured.');
  const body = JSON.stringify({ task, input });
  if (body.length > 24000) throw new AiError('That is too much text to send.');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 30000);
  try {
    const res = await fetch(AI_ENDPOINT, {
      method: 'POST',
      signal: ctl.signal,
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
      body,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new AiError((data && typeof data.error === 'string' && data.error.slice(0, 200)) || `The AI service answered ${res.status}.`);
    return data as T;
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw new AiError('The AI service did not answer. Everything else still works.');
  } finally {
    clearTimeout(t);
  }
}

/** Pull a plain string out of loosely shaped AI JSON. Never HTML: render with textContent only. */
export function aiText(v: unknown, max = 4000): string {
  if (typeof v === 'string') return v.slice(0, max);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    for (const k of ['text', 'explanation', 'result', 'output', 'answer', 'content']) if (typeof o[k] === 'string') return (o[k] as string).slice(0, max);
  }
  return '';
}

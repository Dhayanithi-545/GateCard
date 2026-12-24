import { useState } from 'react';
import { AI_LABEL, callAi } from '../lib/ai';
import { cleanText } from '../lib/sanitize';
import { GATE_KEYS, GATE_LABELS, GATE_STATES, type Card, type Component, type GateKey, type Step } from '../lib/types';

interface Props { card: Card; onApply: (patch: Partial<Card>) => void }

interface Draft { title?: string; tagline?: string; problem?: string; principle?: string; components?: Component[]; steps?: Step[] }

const str = (v: unknown, n: number) => (typeof v === 'string' ? cleanText(v, n) : undefined);

/** Defensive parse: the AI returns loosely shaped JSON; keep only known text fields. */
export function parseDraft(data: unknown): Draft {
  const o = (data && typeof data === 'object' ? ((data as Record<string, unknown>).draft ?? data) : {}) as Record<string, unknown>;
  const comps = Array.isArray(o.components) ? o.components.slice(0, 12).flatMap((c) => {
    const x = c as Record<string, unknown>;
    const name = str(x?.name, 80);
    return name ? [{ name, material: str(x.material, 120) ?? '', role: str(x.role, 200) ?? '' }] : [];
  }) : undefined;
  const steps = Array.isArray(o.steps) ? o.steps.slice(0, 10).flatMap((s) => {
    const x = s as Record<string, unknown>;
    const title = str(x?.title, 100);
    return title ? [{ title, text: str(x.text, 1200) ?? '' }] : [];
  }) : undefined;
  return { title: str(o.title, 120), tagline: str(o.tagline, 160), problem: str(o.problem, 6000), principle: str(o.principle, 6000), components: comps, steps };
}

export function parsePrecheck(data: unknown): { key: GateKey; state?: string; note: string }[] {
  const root = (data && typeof data === 'object' ? ((data as Record<string, unknown>).gates ?? data) : {}) as Record<string, unknown>;
  return GATE_KEYS.flatMap((k) => {
    const g = root[k] as Record<string, unknown> | string | undefined;
    if (!g) return [];
    if (typeof g === 'string') return [{ key: k, note: cleanText(g, 400) }];
    const state = typeof g.state === 'string' && (GATE_STATES as readonly string[]).includes(g.state) ? g.state : undefined;
    return [{ key: k, state, note: str(g.reason ?? g.note ?? g.comment, 400) ?? '' }];
  });
}

/**
 * The AI co-inventor: drafts wording and pre-checks gates. Its output is
 * always labelled, never added as evidence, and never changes a gate by itself.
 */
export default function AiCoInventor({ card, onApply }: Props) {
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState<'' | 'draft' | 'check'>('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [check, setCheck] = useState<ReturnType<typeof parsePrecheck> | null>(null);
  const [err, setErr] = useState('');

  async function runDraft() {
    setBusy('draft'); setErr('');
    try { setDraft(parseDraft(await callAi('draft-invention', { idea: idea.slice(0, 2000), title: card.title }))); } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  }
  async function runCheck() {
    setBusy('check'); setErr('');
    try {
      const input = { title: card.title, problem: card.problem.slice(0, 3000), principle: card.principle.slice(0, 3000), components: card.components, gates: card.gates };
      setCheck(parsePrecheck(await callAi('gate-precheck', input)));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  }

  return (
    <details className="editor-section">
      <summary>AI co-inventor <span className="chip hyp">{AI_LABEL}</span></summary>
      <div className="editor-body">
        <p className="small muted" style={{ margin: 0 }}>Optional. It can suggest wording and point at gates worth a second look. It cannot add evidence: anything it says stays a suggestion until you find a source.</p>
        <label className="field"><span className="label">Describe your idea in a sentence or two</span>
          <textarea value={idea} onChange={(e) => setIdea(e.target.value)} maxLength={2000} placeholder="A bus shelter that collects drinking water from fog" />
        </label>
        <div className="btn-row">
          <button type="button" className={`btn small${busy === 'draft' ? ' is-busy' : ''}`} disabled={!!busy || idea.trim().length < 8} onClick={runDraft}>{busy === 'draft' ? 'Thinking...' : 'Suggest a first draft'}</button>
          <button type="button" className={`btn ghost small${busy === 'check' ? ' is-busy' : ''}`} disabled={!!busy || !card.title} onClick={runCheck}>{busy === 'check' ? 'Checking...' : 'Pre-check my gates'}</button>
        </div>
        {err && <p className="notice danger">{err}</p>}
        {draft && (
          <div className="panel" data-ai-output>
            <span className="chip hyp">{AI_LABEL}</span>
            {draft.title && <h4 style={{ marginTop: 'var(--sp-2)' }}>{draft.title}</h4>}
            {draft.tagline && <p className="small">{draft.tagline}</p>}
            {draft.principle && <p className="small" style={{ whiteSpace: 'pre-wrap' }}>{draft.principle}</p>}
            {draft.components?.length ? <p className="xsmall muted">{draft.components.length} components, {draft.steps?.length ?? 0} steps suggested.</p> : null}
            <div className="btn-row">
              <button type="button" className="btn small" onClick={() => { onApply(Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== undefined && (!Array.isArray(v) || v.length))) as Partial<Card>); setDraft(null); }}>Use as starting text</button>
              <button type="button" className="btn ghost small" onClick={() => setDraft(null)}>Discard</button>
            </div>
          </div>
        )}
        {check && (
          <div className="panel" data-ai-output>
            <span className="chip hyp">{AI_LABEL}</span>
            {check.length === 0 ? <p className="small">No comments came back.</p> : (
              <ul className="small" style={{ paddingLeft: '1.1rem' }}>
                {check.map((c) => <li key={c.key}><strong>{GATE_LABELS[c.key]}{c.state ? ` (AI thinks: ${c.state})` : ''}:</strong> {c.note}</li>)}
              </ul>
            )}
            <p className="xsmall muted">Your gates have not been changed. Decide from the evidence.</p>
          </div>
        )}
      </div>
    </details>
  );
}

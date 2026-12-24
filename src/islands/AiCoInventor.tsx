import { useState } from 'react';
import { AI_DISCLAIMER, AI_LABEL, callAi, type AiMeta } from '../lib/ai';
import { draftClaimsToLedger, parseDraft, parsePrecheck, type DraftSuggestion } from '../lib/aiParse';
import { CLASS_LABELS, GATE_LABELS, STATE_LABELS, type Card, type FeasibilityClass } from '../lib/types';

interface Props { card: Card; onApply: (patch: Partial<Card>) => void }

function Label({ meta }: { meta: AiMeta | null }) {
  return (
    <p className="xsmall" style={{ margin: 0 }}>
      <span className="chip hyp">{meta?.label ? `${meta.label}, not verified` : AI_LABEL}</span>{' '}
      <span className="muted">{meta?.disclaimer ?? AI_DISCLAIMER}</span>
    </p>
  );
}

/**
 * The AI co-inventor: suggests a first draft and pre-checks gates. Output is
 * always labelled. Suggested claims enter the ledger only as unverified
 * hypotheses with no references, and the gates never change by themselves.
 */
export default function AiCoInventor({ card, onApply }: Props) {
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState<'' | 'draft' | 'check'>('');
  const [draft, setDraft] = useState<{ d: DraftSuggestion; meta: AiMeta } | null>(null);
  const [check, setCheck] = useState<{ p: ReturnType<typeof parsePrecheck>; meta: AiMeta } | null>(null);
  const [err, setErr] = useState('');

  async function runDraft() {
    setBusy('draft'); setErr('');
    try {
      const r = await callAi('draft-invention', { idea: idea.trim().slice(0, 1500) });
      setDraft({ d: parseDraft(r.result), meta: r.meta });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  }
  async function runCheck() {
    setBusy('check'); setErr('');
    try {
      const summary = [card.tagline, card.problem, card.principle, card.components.map((c) => `${c.name} (${c.material}): ${c.role}`).join('; ')].join('\n\n').slice(0, 4000);
      const r = await callAi('gate-precheck', { title: card.title.slice(0, 160), summary, claims: card.claims.slice(0, 20).map((c) => c.text.slice(0, 300)) });
      setCheck({ p: parsePrecheck(r.result), meta: r.meta });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  }

  function apply() {
    if (!draft) return;
    const d = draft.d;
    const patch: Partial<Card> = {};
    if (d.title) patch.title = d.title;
    if (d.tagline) patch.tagline = d.tagline;
    if (d.problem) patch.problem = d.problem;
    if (d.principle) patch.principle = d.principle;
    if (d.users.length) patch.users = d.users;
    if (d.components.length) patch.components = d.components;
    if (d.steps.length) patch.steps = d.steps;
    if (d.claims.length) patch.claims = [...card.claims, ...draftClaimsToLedger(d, card.claims.map((c) => c.id))];
    onApply(patch);
    setDraft(null);
  }

  const summaryLen = (card.tagline + card.problem + card.principle).length;

  return (
    <details className="editor-section">
      <summary>AI co-inventor <span className="chip hyp">{AI_LABEL}</span></summary>
      <div className="editor-body">
        <p className="small muted" style={{ margin: 0 }}>Optional. It can suggest wording and point at gates worth a second look. It cannot add evidence: its claims arrive as unverified hypotheses with search terms, for you to source.</p>
        <label className="field"><span className="label">Describe your idea in a sentence or two</span>
          <textarea value={idea} onChange={(e) => setIdea(e.target.value)} maxLength={1500} placeholder="A bus shelter that collects drinking water from fog" />
        </label>
        <div className="btn-row">
          <button type="button" className={`btn small${busy === 'draft' ? ' is-busy' : ''}`} disabled={!!busy || idea.trim().length < 10} onClick={runDraft}>{busy === 'draft' ? 'Thinking...' : 'Suggest a first draft'}</button>
          <button type="button" className={`btn ghost small${busy === 'check' ? ' is-busy' : ''}`} disabled={!!busy || !card.title || summaryLen < 20} onClick={runCheck}>{busy === 'check' ? 'Checking...' : 'Pre-check my gates'}</button>
        </div>
        {err && <p className="notice danger" role="alert">{err}</p>}
        {draft && (
          <div className="panel stack" data-ai-output>
            <Label meta={draft.meta} />
            {draft.d.title && <h4 style={{ margin: 0 }}>{draft.d.title}</h4>}
            {draft.d.tagline && <p className="small" style={{ margin: 0 }}>{draft.d.tagline}</p>}
            {draft.d.principle && <p className="small" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{draft.d.principle}</p>}
            <p className="xsmall muted" style={{ margin: 0 }}>{draft.d.components.length} components, {draft.d.steps.length} steps, {draft.d.claims.length} unverified claims suggested.</p>
            {draft.d.openQuestions.length > 0 && <ul className="small" style={{ margin: 0 }}>{draft.d.openQuestions.map((q) => <li key={q}>{q}</li>)}</ul>}
            <div className="btn-row">
              <button type="button" className="btn small" onClick={apply}>Use as starting text</button>
              <button type="button" className="btn ghost small" onClick={() => setDraft(null)}>Discard</button>
            </div>
          </div>
        )}
        {check && (
          <div className="panel stack" data-ai-output>
            <Label meta={check.meta} />
            {check.p.gates.length === 0 ? <p className="small">No comments came back.</p> : (
              <ul className="small" style={{ paddingLeft: '1.1rem', margin: 0 }}>
                {check.p.gates.map((g) => <li key={g.key}><strong>{GATE_LABELS[g.key]}{g.state ? ` (AI thinks ${STATE_LABELS[g.state].toLowerCase()}; yours: ${STATE_LABELS[card.gates[g.key].state].toLowerCase()})` : ''}:</strong> {g.reason}{g.searchTerms.length ? <span className="muted"> Search: {g.searchTerms.join(', ')}</span> : null}</li>)}
              </ul>
            )}
            {check.p.constraints.length > 0 && <p className="small" style={{ margin: 0 }}><strong>Key constraints:</strong> {check.p.constraints.join('; ')}</p>}
            {check.p.classGuess && <p className="xsmall muted" style={{ margin: 0 }}>AI class guess: {CLASS_LABELS[check.p.classGuess as FeasibilityClass] ?? check.p.classGuess}. GateCard ignores this: your verdict comes from your gates.</p>}
            <p className="xsmall muted" style={{ margin: 0 }}>Your gates have not been changed. Decide from the evidence.</p>
          </div>
        )}
      </div>
    </details>
  );
}

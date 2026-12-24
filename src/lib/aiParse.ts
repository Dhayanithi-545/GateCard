// Defensive parsers for gatecard-ai results (docs/AI_GATEWAY.md 3.2).
// Output is plain text only; nothing here is ever rendered as HTML.
import { cleanText } from './sanitize';
import { CONFIDENCES, GATE_KEYS, GATE_STATES, type Claim, type Component, type GateKey, type GateState, type Step } from './types';

const str = (v: unknown, n: number) => (typeof v === 'string' ? cleanText(v, n) : '');
const strs = (v: unknown, k: number, n: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, k).map((x) => cleanText(x, n)) : []);
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export interface DraftSuggestion {
  title: string; tagline: string; problem: string; principle: string;
  users: string[]; components: Component[]; steps: Step[];
  claims: { text: string; confidence: Claim['confidence']; searchTerms: string[] }[];
  openQuestions: string[];
}

export function parseDraft(result: unknown): DraftSuggestion {
  const o = obj(result);
  return {
    title: str(o.title, 120), tagline: str(o.tagline, 160), problem: str(o.problem, 6000), principle: str(o.principle, 6000),
    users: strs(o.users, 12, 200),
    components: (Array.isArray(o.components) ? o.components : []).slice(0, 15).map(obj).filter((c) => str(c.name, 80)).map((c) => ({ name: str(c.name, 80), material: str(c.material, 120), role: str(c.role, 200) })),
    steps: (Array.isArray(o.steps) ? o.steps : []).slice(0, 12).map(obj).filter((x) => str(x.title, 100)).map((x) => ({ title: str(x.title, 100), text: str(x.text, 1200) })),
    claims: (Array.isArray(o.claims) ? o.claims : []).slice(0, 20).map(obj).filter((c) => str(c.text, 600)).map((c) => ({
      text: str(c.text, 600),
      confidence: (CONFIDENCES as readonly string[]).includes(String(c.confidence)) ? (c.confidence as Claim['confidence']) : 'low',
      searchTerms: strs(c.search_terms, 5, 80),
    })),
    openQuestions: strs(o.open_questions, 10, 300),
  };
}

/** AI claims become ledger entries ONLY as unverified hypotheses, with no references. */
export function draftClaimsToLedger(d: DraftSuggestion, existing: string[]): Claim[] {
  const used = new Set(existing);
  return d.claims.map((c, i) => {
    let id = `ai-${i + 1}`;
    while (used.has(id)) id = `${id}-x`;
    used.add(id);
    return { id, text: c.text, status: 'unverified-hypothesis', confidence: c.confidence, refs: [] };
  });
}

export interface PrecheckGate { key: GateKey; state?: GateState; reason: string; searchTerms: string[] }
export function parsePrecheck(result: unknown): { gates: PrecheckGate[]; constraints: string[]; classGuess: string } {
  const o = obj(result);
  const g = obj(o.gates);
  const gates = GATE_KEYS.flatMap((k) => {
    const x = obj(g[k]);
    if (!Object.keys(x).length) return [];
    const state = (GATE_STATES as readonly string[]).includes(String(x.state)) ? (x.state as GateState) : undefined;
    return [{ key: k, state, reason: str(x.reason, 400), searchTerms: strs(x.search_terms, 5, 80) }];
  });
  return { gates, constraints: strs(o.key_constraints, 8, 300), classGuess: str(o.feasibility_class_guess, 60) };
}

export interface Eli { explanation: string; analogy: string; keyWords: { word: string; meaning: string }[] }
export function parseEli(result: unknown): Eli {
  const o = obj(result);
  return {
    explanation: str(o.explanation, 3000), analogy: str(o.analogy, 800),
    keyWords: (Array.isArray(o.key_words) ? o.key_words : []).slice(0, 8).map(obj).filter((k) => str(k.word, 60)).map((k) => ({ word: str(k.word, 60), meaning: str(k.meaning, 300) })),
  };
}

export interface QuizQ { q: string; options: string[]; answer: number; why: string }
export function parseQuiz(result: unknown): QuizQ[] {
  const list = Array.isArray(obj(result).questions) ? (obj(result).questions as unknown[]) : [];
  return list.slice(0, 8).flatMap((raw) => {
    const o = obj(raw);
    const q = str(o.question, 300);
    const options = strs(o.choices, 4, 200);
    const answer = typeof o.answer_index === 'number' ? o.answer_index : -1;
    if (!q || options.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= options.length) return [];
    return [{ q, options, answer, why: str(o.explanation, 400) }];
  });
}

export interface RelativeSuggestion { name: string; kind: string; why: string; searchTerms: string[]; url: string | null }
export function parseRelatives(result: unknown): RelativeSuggestion[] {
  const list = Array.isArray(obj(result).relatives) ? (obj(result).relatives as unknown[]) : [];
  return list.slice(0, 8).map(obj).filter((r) => str(r.name, 120)).map((r) => {
    const u = typeof r.url === 'string' && /^https:\/\/[^\s"<>]+$/.test(r.url) && r.url.length < 500 ? r.url : null;
    return { name: str(r.name, 120), kind: str(r.kind, 30), why: str(r.why_related, 400), searchTerms: strs(r.search_terms, 5, 80), url: u };
  });
}

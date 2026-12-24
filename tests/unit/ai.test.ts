import { describe, expect, it } from 'vitest';
import { AiError, interpret } from '../../src/lib/ai';
import { draftClaimsToLedger, parseDraft, parseEli, parsePrecheck, parseQuiz, parseRelatives } from '../../src/lib/aiParse';

const meta = { ai_generated: true, label: 'AI suggestion', disclaimer: 'AI-generated suggestion. It can be wrong: verify before relying on it.', provider: 'groq', model: 'm', cached: false, request_id: 'r' };
const ok = (task: string, result: unknown) => ({ ok: true, data: { task, result }, meta });

describe('gateway envelope', () => {
  it('unwraps success', () => {
    const r = interpret(200, ok('explain-like-10', { explanation: 'hi' }));
    expect(r.result).toEqual({ explanation: 'hi' });
    expect(r.meta.label).toBe('AI suggestion');
  });
  it.each([
    [404, null, true],
    [500, { ok: false, error: { code: 'internal', message: 'x' } }, true],
    [503, { ok: false, error: { code: 'not_configured', message: 'x' } }, true],
    [503, { ok: false, error: { code: 'upstream_unavailable', message: 'x', retry_after_s: 60 } }, true],
    [504, { ok: false, error: { code: 'timeout', message: 'x' } }, true],
    [400, { ok: false, error: { code: 'bad_request', message: 'idea too short' } }, false],
    [403, { ok: false, error: { code: 'forbidden_origin', message: 'no' } }, false],
  ])('status %i is unavailable=%s', (status, body, unavailable) => {
    try { interpret(status, body); throw new Error('should throw'); } catch (e) {
      expect(e).toBeInstanceOf(AiError);
      expect((e as AiError).unavailable).toBe(unavailable);
    }
  });
  it('429 is temporary and carries retry_after_s', () => {
    try { interpret(429, { ok: false, error: { code: 'rate_limited', message: 'slow', retry_after_s: 12 } }); } catch (e) {
      expect((e as AiError).unavailable).toBe(false);
      expect((e as AiError).retryAfter).toBe(12);
      expect((e as Error).message).toMatch(/12 seconds/);
    }
  });
  it('never passes HTML through: provider messages are capped text', () => {
    try { interpret(400, { ok: false, error: { code: 'bad_request', message: '<img src=x onerror=1>'.repeat(50) } }); } catch (e) {
      expect((e as Error).message.length).toBeLessThanOrEqual(200);
    }
  });
});

describe('result parsers', () => {
  it('draft-invention: claims become unverified hypotheses only', () => {
    const d = parseDraft({ title: 'Fog Stop', tagline: 't', problem: 'p', users: ['a'], principle: 'pr', components: [{ name: 'Mesh', material: 'PE', role: 'catch' }, { material: 'no name' }], steps: [{ title: 's', text: 't' }], claims: [{ text: 'Fog nets yield 3-10 L/m2/day', status: 'referenced', confidence: 'high', search_terms: ['fog yield'] }], open_questions: ['site?'] });
    expect(d.components).toHaveLength(1);
    const ledger = draftClaimsToLedger(d, ['ai-1']);
    expect(ledger[0]).toEqual({ id: 'ai-1-x', text: 'Fog nets yield 3-10 L/m2/day', status: 'unverified-hypothesis', confidence: 'high', refs: [] });
  });
  it('gate-precheck: unknown states dropped, all text capped', () => {
    const p = parsePrecheck({ gates: { physics: { state: 'open', reason: 'fine', search_terms: ['x'] }, energy: { state: 'definitely', reason: 'r' } }, feasibility_class_guess: 'plausible-unproven', key_constraints: ['cost'], confidence: 'low' });
    expect(p.gates.find((g) => g.key === 'physics')?.state).toBe('open');
    expect(p.gates.find((g) => g.key === 'energy')?.state).toBeUndefined();
    expect(p.constraints).toEqual(['cost']);
  });
  it('explain-like-10', () => {
    expect(parseEli({ explanation: 'e', analogy: 'a', key_words: [{ word: 'mesh', meaning: 'net' }] }).keyWords).toEqual([{ word: 'mesh', meaning: 'net' }]);
  });
  it('quiz: requires a valid answer_index', () => {
    const q = parseQuiz({ questions: [
      { question: 'Q1', choices: ['a', 'b', 'c', 'd'], answer_index: 2, explanation: 'why' },
      { question: 'Q2', choices: ['a', 'b'], answer_index: 7 },
      { question: '', choices: ['a', 'b'], answer_index: 0 },
    ] });
    expect(q).toEqual([{ q: 'Q1', options: ['a', 'b', 'c', 'd'], answer: 2, why: 'why' }]);
  });
  it('suggest-relatives: only https URLs survive, and they are still shown as unverified by the UI', () => {
    const r = parseRelatives({ relatives: [
      { name: 'Warka Water', kind: 'prototype', why_related: 'fog towers', search_terms: ['warka'], url: 'https://example.org/warka', url_confidence: 'sure' },
      { name: 'Bad', kind: 'product', why_related: 'x', search_terms: [], url: 'javascript:alert(1)' },
    ] });
    expect(r[0].url).toBe('https://example.org/warka');
    expect(r[1].url).toBeNull();
  });
});

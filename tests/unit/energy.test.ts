import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeBudget, evaluate, formatNumber, FormulaError, identifiers } from '../../src/lib/energy';
import type { Card } from '../../src/lib/types';

const card = (id: string) => JSON.parse(readFileSync(`src/content/inventions/${id}.json`, 'utf8')) as Card;

describe('formula evaluator', () => {
  it('respects precedence, unary minus and right-associative powers', () => {
    expect(evaluate('1 + 2 * 3', {})).toBe(7);
    expect(evaluate('(1 + 2) * 3', {})).toBe(9);
    expect(evaluate('-2 ^ 2', {})).toBe(4); // unary minus binds tighter than ^ in this grammar (documented)
    expect(evaluate('-(2 ^ 2)', {})).toBe(-4);
    expect(evaluate('2 ^ 3 ^ 2', {})).toBe(512);
    expect(evaluate('1.5e3 / 3', {})).toBe(500);
    expect(evaluate('a * b - c', { a: 2, b: 5, c: 1 })).toBe(9);
  });
  it('refuses anything that is not arithmetic', () => {
    for (const bad of ['constructor', 'process.exit(1)', 'a; b', 'alert`1`', '__proto__', 'x[0]', '"s"', '1 +', '(1']) {
      expect(() => evaluate(bad, { a: 1, b: 2, x: 3 })).toThrow(FormulaError);
    }
    expect(() => evaluate('1'.repeat(500), {})).toThrow(/too long/);
  });
  it('lists identifiers', () => {
    expect(identifiers('m * g * h / t')).toEqual(['m', 'g', 'h', 't']);
  });
  it('formats large and small numbers deterministically', () => {
    expect(formatNumber(16596.1)).toBe('16,600');
    expect(formatNumber(2.2e11)).toBe('2.20 × 10^11');
    expect(formatNumber(0.0001)).toBe('1.00 × 10^-4');
    expect(formatNumber(NaN)).toBe('—');
  });
});

describe('energy budgets on the editorial cards', () => {
  it('doormat: about 16,600 steps per phone charge and 415 days at 40 steps a day', () => {
    const r = Object.fromEntries(computeBudget(card('footstep-doormat').energyBudget!).map((x) => [x.key, x.value]));
    expect(r.battery).toBeCloseTo(13.83 * 3600, 6);
    expect(r.steps).toBeCloseTo(16596, 0);
    expect(r.days).toBeCloseTo(414.9, 1);
    expect(r.Emax).toBeCloseTo(70 * 9.80665 * 0.005, 6);
  });
  it('gravity train: 42 minutes for any chord, about 20 km deep for 1,000 km', () => {
    const r = Object.fromEntries(computeBudget(card('gravity-train').energyBudget!).map((x) => [x.key, x.value]));
    expect(r.T).toBeCloseTo(42.2, 1);
    expect(r.depth).toBeCloseTo(19.65, 1);
  });
  it('overrides change outputs, and are deterministic', () => {
    const b = card('footstep-doormat').energyBudget!;
    const a1 = computeBudget(b, { perday: 20000 });
    const a2 = computeBudget(b, { perday: 20000 });
    expect(a1).toEqual(a2);
    expect(a1.find((x) => x.key === 'days')!.value).toBeLessThan(1);
  });
  it('every card with a budget computes finite outputs', () => {
    for (const f of readdirSync('src/content/inventions')) {
      const c = JSON.parse(readFileSync(`src/content/inventions/${f}`, 'utf8')) as Card;
      if (!c.energyBudget) continue;
      for (const out of computeBudget(c.energyBudget)) expect({ card: c.id, key: out.key, finite: Number.isFinite(out.value) }).toEqual({ card: c.id, key: out.key, finite: true });
    }
  });
});

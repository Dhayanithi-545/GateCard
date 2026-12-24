import { describe, expect, it } from 'vitest';
import { deriveClass, explainClass } from '../../src/lib/derive';
import { GATE_KEYS, type GateState, type Gates } from '../../src/lib/types';

const gates = (over: Partial<Record<string, GateState>> = {}, base: GateState = 'open'): Gates =>
  Object.fromEntries(GATE_KEYS.map((k) => [k, { state: over[k] ?? base, reason: 'r', claimIds: [] }])) as unknown as Gates;

describe('feasibility derivation rule', () => {
  it('rule 1: closed physics always means violates-known-constraints', () => {
    expect(deriveClass(gates({ physics: 'closed' }))).toBe('violates-known-constraints');
    expect(deriveClass(gates({ physics: 'closed' }, 'ajar'))).toBe('violates-known-constraints');
    expect(deriveClass(gates({ physics: 'closed' }, 'unassessed'))).toBe('violates-known-constraints');
  });
  it('rule 2: all open means established-science', () => {
    expect(deriveClass(gates())).toBe('established-science');
  });
  it('rule 3: another closed gate or any unassessed gate means speculative', () => {
    expect(deriveClass(gates({ materials: 'closed' }))).toBe('speculative');
    expect(deriveClass(gates({ cost: 'unassessed' }))).toBe('speculative');
    expect(deriveClass(gates({ materials: 'closed', energy: 'ajar' }))).toBe('speculative');
    expect(deriveClass(gates({ physics: 'unassessed' }))).toBe('speculative');
  });
  it('rule 4: open/ajar only with at least one ajar means engineering-extrapolation', () => {
    expect(deriveClass(gates({ safety: 'ajar' }))).toBe('engineering-extrapolation');
    expect(deriveClass(gates({}, 'ajar'))).toBe('engineering-extrapolation');
    expect(deriveClass(gates({ physics: 'ajar' }))).toBe('engineering-extrapolation');
  });
  it('is total: every one of the 4^6 combinations maps to exactly one class', () => {
    const states: GateState[] = ['open', 'ajar', 'closed', 'unassessed'];
    const seen = new Set<string>();
    for (let n = 0; n < 4 ** 6; n++) {
      const over: Record<string, GateState> = {};
      GATE_KEYS.forEach((k, i) => { over[k] = states[Math.floor(n / 4 ** i) % 4]; });
      seen.add(deriveClass(gates(over)));
    }
    expect([...seen].sort()).toEqual(['engineering-extrapolation', 'established-science', 'speculative', 'violates-known-constraints']);
  });
  it('explains which rule fired', () => {
    expect(explainClass(gates({ physics: 'closed' }))).toMatch(/Rule 1/);
    expect(explainClass(gates())).toMatch(/Rule 2/);
    expect(explainClass(gates({ cost: 'closed', ethics: 'unassessed' }))).toMatch(/Rule 3.*closed: cost; unassessed: ethics/);
    expect(explainClass(gates({ safety: 'ajar' }))).toMatch(/Rule 4.*safety is only ajar/);
  });
});

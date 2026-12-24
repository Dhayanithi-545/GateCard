import { GATE_KEYS, type FeasibilityClass, type Gates } from './types';

/**
 * The feasibility class is never chosen by hand. It is derived from the six
 * gates with one fixed, published rule (also shown on the Method page):
 *
 *  1. Physics gate Closed                         -> violates-known-constraints
 *  2. All six gates Open                          -> established-science
 *  3. Any other gate Closed, or any gate Unassessed -> speculative
 *  4. Otherwise (every gate Open or Ajar, >=1 Ajar) -> engineering-extrapolation
 *
 * Order matters: a closed physics gate outranks everything, and a closed
 * non-physics gate outranks "ajar" so an invention with an impossible
 * material is never called "engineering extrapolation".
 */
export function deriveClass(gates: Gates): FeasibilityClass {
  if (gates.physics.state === 'closed') return 'violates-known-constraints';
  const states = GATE_KEYS.map((k) => gates[k].state);
  if (states.every((s) => s === 'open')) return 'established-science';
  if (states.some((s) => s === 'closed' || s === 'unassessed')) return 'speculative';
  return 'engineering-extrapolation';
}

/** Human-readable explanation of which rule fired, for the card page. */
export function explainClass(gates: Gates): string {
  if (gates.physics.state === 'closed') return 'Rule 1 fired: the Physics gate is closed.';
  const states = GATE_KEYS.map((k) => gates[k].state);
  if (states.every((s) => s === 'open')) return 'Rule 2 fired: all six gates are open.';
  const closed = GATE_KEYS.filter((k) => gates[k].state === 'closed');
  const unassessed = GATE_KEYS.filter((k) => gates[k].state === 'unassessed');
  if (closed.length || unassessed.length) {
    const parts: string[] = [];
    if (closed.length) parts.push(`closed: ${closed.join(', ')}`);
    if (unassessed.length) parts.push(`unassessed: ${unassessed.join(', ')}`);
    return `Rule 3 fired (${parts.join('; ')}).`;
  }
  const ajar = GATE_KEYS.filter((k) => gates[k].state === 'ajar');
  return `Rule 4 fired: nothing is closed, but ${ajar.join(', ')} ${ajar.length === 1 ? 'is' : 'are'} only ajar.`;
}

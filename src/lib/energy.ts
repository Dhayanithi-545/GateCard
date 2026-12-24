import type { EnergyBudget } from './types';

// A tiny, safe arithmetic evaluator for energy-budget formulas.
// Grammar: expr := term (('+'|'-') term)* ; term := power (('*'|'/') power)* ;
// power := unary ('^' power)? ; unary := '-' unary | atom ;
// atom := number | identifier | '(' expr ')'.
// No eval, no Function, no property access: identifiers resolve only against
// the variables map, so user-written formulas in drafts cannot run code.

type Token = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

export class FormulaError extends Error {}

const MAX_EXPR = 400;

export function tokenize(src: string): Token[] {
  if (src.length > MAX_EXPR) throw new FormulaError('Formula is too long');
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
      if (!m) throw new FormulaError(`Bad number at ${i}`);
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      out.push({ t: 'id', v: m[0] });
      i += m[0].length;
      continue;
    }
    if ('+-*/^()'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new FormulaError(`Unexpected character "${c}"`);
  }
  return out;
}

export function evaluate(expr: string, vars: Record<string, number>): number {
  const toks = tokenize(expr);
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string) => {
    const tk = toks[p];
    if (!tk || (v !== undefined && !(tk.t === 'op' && tk.v === v))) throw new FormulaError(`Expected ${v ?? 'token'}`);
    p++;
    return tk;
  };
  const parseExpr = (): number => {
    let v = parseTerm();
    while (peek()?.t === 'op' && (peek()!.v === '+' || peek()!.v === '-')) {
      const op = eat().v;
      const r = parseTerm();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const parseTerm = (): number => {
    let v = parsePower();
    while (peek()?.t === 'op' && (peek()!.v === '*' || peek()!.v === '/')) {
      const op = eat().v;
      const r = parsePower();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const parsePower = (): number => {
    const base = parseUnary();
    if (peek()?.t === 'op' && peek()!.v === '^') {
      eat('^');
      return Math.pow(base, parsePower());
    }
    return base;
  };
  const parseUnary = (): number => {
    if (peek()?.t === 'op' && peek()!.v === '-') { eat('-'); return -parseUnary(); }
    return parseAtom();
  };
  const parseAtom = (): number => {
    const tk = peek();
    if (!tk) throw new FormulaError('Unexpected end of formula');
    if (tk.t === 'num') { p++; return tk.v; }
    if (tk.t === 'id') {
      p++;
      if (!Object.prototype.hasOwnProperty.call(vars, tk.v)) throw new FormulaError(`Unknown name "${tk.v}"`);
      return vars[tk.v];
    }
    if (tk.v === '(') { eat('('); const v = parseExpr(); eat(')'); return v; }
    throw new FormulaError(`Unexpected "${tk.v}"`);
  };
  const v = parseExpr();
  if (p !== toks.length) throw new FormulaError('Unexpected trailing input');
  return v;
}

/** Identifiers referenced by a formula (for validation). */
export function identifiers(expr: string): string[] {
  return tokenize(expr).filter((t) => t.t === 'id').map((t) => t.v as string);
}

export interface BudgetResult {
  key: string;
  label: string;
  unit: string;
  expr: string;
  value: number;
  display: string;
}

export function formatNumber(v: number, digits = 3): string {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e7 || a < 1e-3)) {
    const [m, e] = v.toExponential(Math.max(0, digits - 1)).split('e');
    return `${m} × 10^${Number(e)}`;
  }
  return Number(v.toPrecision(digits)).toLocaleString('en-GB', { maximumFractionDigits: 6 });
}

/** Deterministically compute every output in order; later outputs may use earlier ones. */
export function computeBudget(budget: EnergyBudget, overrides: Record<string, number> = {}): BudgetResult[] {
  const vars: Record<string, number> = {};
  for (const inp of budget.inputs) {
    const o = overrides[inp.key];
    vars[inp.key] = typeof o === 'number' && Number.isFinite(o) ? o : inp.value;
  }
  return budget.outputs.map((out) => {
    let value: number;
    try {
      value = evaluate(out.expr, vars);
    } catch {
      value = NaN;
    }
    vars[out.key] = value;
    return { key: out.key, label: out.label, unit: out.unit, expr: out.expr, value, display: formatNumber(value, out.digits ?? 3) };
  });
}

/** Pretty formula for display: ids replaced by labels is too noisy, so we just tidy operators. */
export function prettyFormula(expr: string): string {
  return expr.replace(/\*/g, ' × ').replace(/\//g, ' ÷ ').replace(/\s+/g, ' ').trim();
}

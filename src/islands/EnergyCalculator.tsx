import { useMemo, useState } from 'react';
import { computeBudget, prettyFormula } from '../lib/energy';
import type { Claim, EnergyBudget } from '../lib/types';

interface Props { budget: EnergyBudget; claims: Claim[] }

/** Deterministic back-of-envelope calculator. Every input shows its source or its assumption. */
export default function EnergyCalculator({ budget, claims }: Props) {
  const initial = useMemo(() => Object.fromEntries(budget.inputs.map((i) => [i.key, i.value])), [budget]);
  const [vals, setVals] = useState<Record<string, number>>(initial);
  const results = useMemo(() => computeBudget(budget, vals), [budget, vals]);
  const dirty = budget.inputs.some((i) => vals[i.key] !== i.value);
  const claimText = (id?: string) => claims.find((c) => c.id === id);

  return (
    <div className="panel flush">
      <div className="calc">
        <div className="calc-inputs">
          <p className="small" style={{ margin: 0 }}><strong>{budget.question}</strong></p>
          {budget.inputs.map((inp) => {
            const c = claimText(inp.claimId);
            const slider = inp.min !== undefined && inp.max !== undefined;
            const id = `in-${inp.key}`;
            return (
              <div className="calc-input" key={inp.key}>
                <label htmlFor={id} id={`lbl-${inp.key}`} className="label">{inp.label} <span className="muted">({inp.unit})</span></label>
                <div className="row">
                  {slider ? (
                    <input type="range" aria-labelledby={`lbl-${inp.key}`} min={inp.min} max={inp.max} step={inp.step ?? 'any'} value={vals[inp.key]} onChange={(e) => setVals((v) => ({ ...v, [inp.key]: Number(e.target.value) }))} />
                  ) : (
                    <span className="xsmall muted">{c ? 'Fixed by evidence' : 'Fixed'}</span>
                  )}
                  <input
                    id={id}
                    type="number"
                    inputMode="decimal"
                    value={Number.isFinite(vals[inp.key]) ? vals[inp.key] : ''}
                    step={inp.step ?? 'any'}
                    min={inp.min}
                    max={inp.max}
                    onChange={(e) => { const n = Number(e.target.value); setVals((v) => ({ ...v, [inp.key]: Number.isFinite(n) ? n : v[inp.key] })); }}
                  />
                </div>
                <span className="src">
                  {c ? (<>Source: <a href={`#claim-${c.id}`}>claim {c.id}</a>{c.status === 'unverified-hypothesis' ? ' (unverified hypothesis)' : ''}</>) : (<>Assumption: {inp.assumption}</>)}
                </span>
              </div>
            );
          })}
          <div className="btn-row">
            <button className="btn ghost small" type="button" onClick={() => setVals(initial)} disabled={!dirty}>Reset inputs</button>
          </div>
        </div>
        <div className="calc-outputs" aria-live="polite">
          {results.map((r, i) => (
            <div className={`calc-out${i === results.length - 1 ? ' key' : ''}`} key={r.key}>
              <span className="label">{r.label}</span>
              <span className="v">{r.display} <span className="small muted">{r.unit}</span></span>
              <span className="f">{r.key} = {prettyFormula(r.expr)}</span>
            </div>
          ))}
          <p className="small" style={{ margin: 0 }}>{dirty ? 'You changed the inputs: the editorial conclusion below used the original values.' : ''}</p>
          <p className="small" style={{ margin: 0 }}><strong>Editorial reading:</strong> {budget.conclusion}</p>
          <p className="xsmall muted" style={{ margin: 0 }}>Computed in your browser with a fixed formula evaluator. Same inputs, same answer, every time. Values shown to three significant figures.</p>
        </div>
      </div>
    </div>
  );
}

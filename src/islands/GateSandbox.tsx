import { useMemo, useState } from 'react';
import { deriveClass, explainClass } from '../lib/derive';
import { CLASS_LABELS, GATE_KEYS, GATE_LABELS, GATE_STATES, STATE_LABELS, type GateKey, type GateState, type Gates } from '../lib/types';

interface Props { gates: Gates; title: string }

const NEXT: Record<GateState, GateState> = { closed: 'ajar', ajar: 'open', open: 'unassessed', unassessed: 'closed' };
const SHORT: Partial<Record<GateKey, string>> = { cost: 'Cost', ethics: 'Ethics' };

function whatItTakes(k: GateKey, from: GateState, to: GateState): string {
  const name = GATE_LABELS[k].toLowerCase();
  if (from === to) return '';
  if (to === 'open' && from === 'closed') return `You are imagining that the ${name} problem is fully solved. That is the single biggest assumption you can make here.`;
  if (to === 'open') return `You are assuming the open questions about ${name} get answered in its favour.`;
  if (to === 'ajar' && from === 'closed') return `You are assuming a breakthrough turns a hard ${name} barrier into a merely unproven one.`;
  if (to === 'closed') return `You are imagining a new ${name} barrier the curators did not find.`;
  if (to === 'unassessed') return `You are setting aside the evidence on ${name} entirely.`;
  return `You are assuming ${name} becomes harder than the evidence suggests.`;
}

/**
 * "What would it take?" A sandbox for flipping gates to see how the derived
 * class responds. It never changes the official verdict, and says so.
 */
export default function GateSandbox({ gates, title }: Props) {
  const official = useMemo(() => deriveClass(gates), [gates]);
  const [sandbox, setSandbox] = useState<Record<GateKey, GateState>>(() => Object.fromEntries(GATE_KEYS.map((k) => [k, gates[k].state])) as Record<GateKey, GateState>);
  const [bump, setBump] = useState(0);

  const sandGates = useMemo(() => Object.fromEntries(GATE_KEYS.map((k) => [k, { ...gates[k], state: sandbox[k] }])) as unknown as Gates, [sandbox, gates]);
  const cls = deriveClass(sandGates);
  const changed = GATE_KEYS.filter((k) => sandbox[k] !== gates[k].state);

  const set = (k: GateKey, s: GateState) => { setSandbox((x) => ({ ...x, [k]: s })); setBump((b) => b + 1); };

  return (
    <section className="sandbox" aria-labelledby="sandbox-title">
      <div className="sandbox-head">
        <div>
          <h3 id="sandbox-title" style={{ margin: 0 }}>What would it take?</h3>
          <p className="small muted" style={{ margin: 0 }}>A sandbox. Flip any gate to see how the rule responds. The official verdict for {title} does not change.</p>
        </div>
        <button className="btn ghost small" type="button" onClick={() => { setSandbox(Object.fromEntries(GATE_KEYS.map((k) => [k, gates[k].state])) as Record<GateKey, GateState>); setBump((b) => b + 1); }} disabled={changed.length === 0}>
          Reset to the evidence
        </button>
      </div>

      <ul className="gate-rail" role="list" aria-label="Sandbox gates">
        {GATE_KEYS.map((k, i) => (
          <li key={k} style={{ listStyle: 'none' }}>
            <button
              type="button"
              className="gate"
              data-state={sandbox[k]}
              style={{ ['--i' as string]: i, width: '100%' }}
              aria-pressed={sandbox[k] !== gates[k].state}
              aria-label={`${GATE_LABELS[k]}: ${STATE_LABELS[sandbox[k]]}${sandbox[k] !== gates[k].state ? ` (evidence says ${STATE_LABELS[gates[k].state]})` : ''}. Activate to try ${STATE_LABELS[NEXT[sandbox[k]]]}.`}
              onClick={() => set(k, NEXT[sandbox[k]])}
              onKeyDown={(e) => {
                const idx = GATE_STATES.indexOf(sandbox[k]);
                if (e.key === 'ArrowUp') { e.preventDefault(); set(k, GATE_STATES[(idx + 3) % 4]); }
                if (e.key === 'ArrowDown') { e.preventDefault(); set(k, GATE_STATES[(idx + 1) % 4]); }
              }}
            >
              <span className="gate-frame" aria-hidden="true"><span className="gate-leaf" /></span>
              <span className="gate-name">{SHORT[k] ?? GATE_LABELS[k]}</span>
              <span className="gate-state">{STATE_LABELS[sandbox[k]]}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="sandbox-verdict" aria-live="polite">
        <span>Official:</span>
        <span className="verdict" data-class={official}>{CLASS_LABELS[official]}</span>
        <span className="arrow" aria-hidden="true">then, in the sandbox:</span>
        <span key={bump} className={`verdict${changed.length ? ' changed' : ''}`} data-class={cls}>{CLASS_LABELS[cls]}</span>
      </div>
      <p className="small" style={{ margin: 0 }}>{explainClass(sandGates)}</p>
      {changed.length > 0 && (
        <ul className="small" style={{ margin: 0, paddingLeft: '1.2rem' }}>
          {changed.map((k) => <li key={k}>{whatItTakes(k, gates[k].state, sandbox[k])}</li>)}
        </ul>
      )}
      <p className="xsmall muted" style={{ margin: 0 }}>Keyboard: Tab to a gate, then Enter to cycle, or the up and down arrows.</p>
    </section>
  );
}

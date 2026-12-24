import { useState } from 'react';
import { CLASS_LABELS, GATE_KEYS, GATE_LABELS, STATE_LABELS, type FeasibilityClass, type GateKey, type Gates } from '../lib/types';

export interface StageCard {
  id: string;
  title: string;
  tagline: string;
  gates: Gates;
  derivedClass: FeasibilityClass;
  svg: string | null;
  href: string;
}

const SHORT: Partial<Record<GateKey, string>> = { cost: 'Cost', ethics: 'Ethics' };

/** The home page's exhibit stage: step through featured cards, tap a gate to read why it stands as it does. */
export default function HeroStage({ cards }: { cards: StageCard[] }) {
  const [i, setI] = useState(0);
  const [gate, setGate] = useState<GateKey | null>(null);
  const c = cards[i];
  if (!c) return null;
  const go = (d: number) => { setI((x) => (x + d + cards.length) % cards.length); setGate(null); };
  const reason = gate ? c.gates[gate].reason : null;

  return (
    <div className="exhibit-stage" aria-roledescription="carousel" aria-label="Featured exhibits">
      <div className="stage-plate" aria-hidden={c.svg ? undefined : true}>
        {c.svg ? <div style={{ position: 'absolute', inset: 0, padding: '0.75rem' }} dangerouslySetInnerHTML={{ __html: c.svg }} /> : null}
      </div>
      <div className="stage-body">
        <div className="stage-title">
          <h2><a href={c.href} style={{ color: 'inherit', textDecoration: 'none' }}>{c.title}</a></h2>
          <span className="verdict" data-class={c.derivedClass}>{CLASS_LABELS[c.derivedClass]}</span>
        </div>
        <ul className="gate-rail" role="list" aria-label={`${c.title}: tap a gate`}>
          {GATE_KEYS.map((k, n) => (
            <li key={`${c.id}-${k}`} style={{ listStyle: 'none' }}>
              <button type="button" className="gate" data-state={c.gates[k].state} style={{ ['--i' as string]: n, width: '100%' }} aria-expanded={gate === k} onClick={() => setGate(gate === k ? null : k)}>
                <span className="gate-frame" aria-hidden="true"><span className="gate-leaf" /></span>
                <span className="gate-name">{SHORT[k] ?? GATE_LABELS[k]}</span>
                <span className="gate-state">{STATE_LABELS[c.gates[k].state]}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="stage-reason" aria-live="polite">
          {reason ? <><strong>{GATE_LABELS[gate!]}:</strong> {reason}</> : c.tagline}
        </p>
        <div className="btn-row" style={{ justifyContent: 'space-between' }}>
          <div className="btn-row">
            <button className="icon-btn" type="button" onClick={() => go(-1)} aria-label="Previous exhibit">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
            <button className="icon-btn" type="button" onClick={() => go(1)} aria-label="Next exhibit">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
            <span className="xsmall muted">Exhibit {i + 1} of {cards.length}</span>
          </div>
          <a className="btn small" href={c.href}>Open the GateCard</a>
        </div>
      </div>
    </div>
  );
}

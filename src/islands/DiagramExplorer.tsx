import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Component, Diagram, Step } from '../lib/types';

interface Props {
  svg: string | null;
  diagram: Diagram;
  components: Component[];
  steps: Step[];
  /** Fallback image URL (drafts, remixes) when there is no inline SVG. */
  imageUrl?: string;
}

type Mode = 'parts' | 'steps' | 'explode';

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Explorable diagram. Works on the reviewed editorial SVG through data hooks:
 *  [data-part="<component name>"]  hover / tap / keyboard to highlight and explain
 *  [data-step="n"]                 step-through of "how it works"
 *  [data-layer] + data-explode-dx/dy  exploded-view slider
 * Without JavaScript the SVG, its caption and the text equivalent still render.
 */
export default function DiagramExplorer({ svg, diagram, components, steps, imageUrl }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>('parts');
  const [active, setActive] = useState<string | null>(null);
  const [step, setStep] = useState(0); // 0 = not started
  const [playing, setPlaying] = useState(false);
  const [explode, setExplode] = useState(0);
  const [hooks, setHooks] = useState({ parts: 0, steps: 0, layers: 0 });

  const byName = useMemo(() => new Map(components.map((c) => [norm(c.name), c])), [components]);
  const activeComp = active ? byName.get(norm(active)) : undefined;

  // Discover hooks and make parts keyboard-reachable.
  useEffect(() => {
    const root = host.current;
    if (!root) return;
    const parts = Array.from(root.querySelectorAll<SVGGElement>('[data-part]'));
    const stepEls = root.querySelectorAll('[data-step]');
    const layers = root.querySelectorAll('[data-layer]');
    setHooks({ parts: parts.length, steps: stepEls.length, layers: layers.length });
    for (const p of parts) {
      const name = p.getAttribute('data-part') ?? '';
      p.setAttribute('tabindex', '0');
      p.setAttribute('role', 'button');
      p.setAttribute('aria-label', `${name}: show what this part does`);
    }
    const svgEl = root.querySelector('svg');
    if (svgEl && !svgEl.getAttribute('role')) svgEl.setAttribute('role', 'img');
  }, [svg]);

  // Reflect active part in the SVG.
  useEffect(() => {
    const root = host.current;
    if (!root) return;
    root.querySelectorAll('[data-part]').forEach((p) => {
      const on = !!active && norm(p.getAttribute('data-part') ?? '') === norm(active);
      p.classList.toggle('is-active', on);
      p.setAttribute('aria-pressed', String(on));
    });
  }, [active, svg]);

  // Reflect step in the SVG.
  useEffect(() => {
    const root = host.current;
    if (!root) return;
    root.querySelectorAll<SVGElement>('[data-step]').forEach((el) => {
      const n = Number(el.getAttribute('data-step'));
      el.classList.toggle('is-future', mode === 'steps' && step > 0 && n > step);
      el.classList.toggle('is-current', mode === 'steps' && n === step);
    });
  }, [step, mode, svg]);

  // Exploded view: translate layers along their declared vectors.
  useEffect(() => {
    const root = host.current;
    if (!root) return;
    const t = mode === 'explode' ? explode / 100 : 0;
    root.querySelectorAll<SVGElement>('[data-layer]').forEach((el) => {
      const dx = Number(el.getAttribute('data-explode-dx') ?? 0) * t;
      const dy = Number(el.getAttribute('data-explode-dy') ?? 0) * t;
      el.style.transform = t ? `translate(${dx}px, ${dy}px)` : '';
    });
  }, [explode, mode, svg]);

  // Autoplay through steps.
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setStep((s) => {
        if (s >= steps.length) { setPlaying(false); return s; }
        return s + 1;
      });
    }, 2200);
    return () => window.clearInterval(id);
  }, [playing, steps.length]);

  const pick = useCallback((name: string | null) => setActive((cur) => (name && cur && norm(cur) === norm(name) ? null : name)), []);

  const onSvgEvent = (e: React.SyntheticEvent) => {
    if (mode !== 'parts') return;
    const part = (e.target as Element).closest?.('[data-part]');
    if (e.type === 'click') pick(part ? part.getAttribute('data-part') : null);
    if (e.type === 'mouseover' && part) setActive(part.getAttribute('data-part'));
  };
  const onSvgKey = (e: React.KeyboardEvent) => {
    const part = (e.target as Element).closest?.('[data-part]');
    if (!part) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMode('parts'); pick(part.getAttribute('data-part')); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const all = Array.from(host.current?.querySelectorAll<SVGElement>('[data-part]') ?? []);
      const i = all.indexOf(part as SVGElement);
      const next = all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
      next?.focus();
      setActive(next?.getAttribute('data-part') ?? null);
      e.preventDefault();
    }
  };

  const tabs: { id: Mode; label: string; show: boolean }[] = [
    { id: 'parts', label: 'Explore the parts', show: components.length > 0 },
    { id: 'steps', label: 'How it works, step by step', show: steps.length > 0 },
    { id: 'explode', label: 'Exploded view', show: hooks.layers > 0 },
  ];
  const curStep = step > 0 ? steps[step - 1] : undefined;

  return (
    <figure className={`plate${active && mode === 'parts' ? ' has-focus' : ''}${mode === 'steps' && step > 0 ? ' stepping' : ''}`} style={{ margin: 0 }}>
      {svg ? (
        <div
          className="plate-svg"
          ref={host}
          onClick={onSvgEvent}
          onMouseOver={onSvgEvent}
          onMouseLeave={() => mode === 'parts' && setActive(null)}
          onKeyDown={onSvgKey}
          onFocus={(e) => { const p = (e.target as Element).closest?.('[data-part]'); if (p && mode === 'parts') setActive(p.getAttribute('data-part')); }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : imageUrl ? (
        <div className="plate-svg"><img src={imageUrl} alt={diagram.alt} loading="lazy" decoding="async" /></div>
      ) : (
        <div className="plate-missing" role="img" aria-label={diagram.alt}>
          <p>Diagram in preparation. Text equivalent: {diagram.alt}</p>
        </div>
      )}
      <div className="plate-controls">
        <div className="plate-tabs" role="tablist" aria-label="Diagram modes">
          {tabs.filter((t) => t.show).map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={mode === t.id} onClick={() => { setMode(t.id); setPlaying(false); if (t.id === 'steps' && step === 0) setStep(1); if (t.id !== 'parts') setActive(null); }}>
              {t.label}
            </button>
          ))}
        </div>

        {mode === 'parts' && (
          <>
            <ul className="part-list" aria-label="Components">
              {components.map((c) => (
                <li key={c.name}>
                  <button type="button" aria-pressed={!!active && norm(active) === norm(c.name)} onClick={() => setActive(c.name)} onMouseEnter={() => setActive(c.name)}>
                    {c.name}
                  </button>
                </li>
              ))}
            </ul>
            <p className="part-info" aria-live="polite">
              {activeComp ? (
                <><strong>{activeComp.name}.</strong> {activeComp.role}. <span className="muted">Material: {activeComp.material}.</span></>
              ) : (
                <span className="muted">{hooks.parts ? 'Hover, tap or tab to a part in the drawing, or pick one from the list.' : 'Pick a part to read what it does.'}</span>
              )}
            </p>
          </>
        )}

        {mode === 'steps' && (
          <div className="step-ctl">
            <button className="icon-btn" type="button" onClick={() => { setPlaying(false); setStep((s) => Math.max(1, s - 1)); }} disabled={step <= 1} aria-label="Previous step">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
            <button className="icon-btn" type="button" onClick={() => { if (step >= steps.length) setStep(1); setPlaying((p) => !p); }} aria-label={playing ? 'Pause' : 'Play all steps'}>
              {playing ? (
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="currentColor" /></svg>
              )}
            </button>
            <button className="icon-btn" type="button" onClick={() => { setPlaying(false); setStep((s) => Math.min(steps.length, s + 1)); }} disabled={step >= steps.length} aria-label="Next step">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
            <output aria-live="polite">
              {curStep ? (<><strong>Step {step} of {steps.length}: {curStep.title}.</strong> {curStep.text}</>) : 'Press play or next.'}
            </output>
          </div>
        )}

        {mode === 'explode' && (
          <label className="field">
            <span className="label">Pull the layers apart: {explode}%</span>
            <input type="range" min={0} max={100} step={1} value={explode} onChange={(e) => setExplode(Number(e.target.value))} aria-valuetext={`${explode} percent exploded`} />
          </label>
        )}
      </div>
    </figure>
  );
}

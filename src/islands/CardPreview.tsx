import { useEffect, useState } from 'react';
import { deriveClass, explainClass } from '../lib/derive';
import { renderMarkdown } from '../lib/sanitize';
import '../lib/purify-client';
import { local } from '../lib/providers/index';
import { CLASS_LABELS, GATE_KEYS, GATE_LABELS, STATE_LABELS, type Card, type Diagram, type GateKey } from '../lib/types';

const SHORT: Partial<Record<GateKey, string>> = { cost: 'Cost', ethics: 'Ethics' };

export function GateRailView({ card, compact = false }: { card: Card; compact?: boolean }) {
  return (
    <ul className={`gate-rail${compact ? ' compact' : ''}`} role="list" aria-label="Gates">
      {GATE_KEYS.map((k, i) => (
        <li key={k} className="gate" data-state={card.gates[k].state} style={{ ['--i' as string]: i }}>
          <span className="gate-frame" aria-hidden="true"><span className="gate-leaf" /></span>
          <span className="gate-name">{SHORT[k] ?? GATE_LABELS[k]}</span>
          <span className="gate-state">{STATE_LABELS[card.gates[k].state]}</span>
          <span className="sr-only">{GATE_LABELS[k]}: {STATE_LABELS[card.gates[k].state]}</span>
        </li>
      ))}
    </ul>
  );
}

/** Resolve a draft diagram to an image URL: local blob, cloud URL, or the parent's reviewed SVG file. */
export function useDiagramUrl(d: Diagram | undefined, cardForSrc?: { parentId?: string; id: string }) {
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => {
    let live = true;
    if (!d) { setUrl(undefined); return; }
    if (d.imageUrl) setUrl(d.imageUrl);
    else if (d.imageId) local.getImageUrl(d.imageId).then((u) => live && setUrl(u));
    else if (d.src && cardForSrc) {
      const owner = cardForSrc.parentId ?? cardForSrc.id;
      setUrl(`${document.body.dataset.base ?? '/'}diagrams/${owner}/${d.src.replace(/\.svg$/, '')}.svg`);
    } else setUrl(undefined);
    return () => { live = false; };
  }, [d?.imageId, d?.imageUrl, d?.src, cardForSrc?.parentId, cardForSrc?.id]);
  return url;
}

/** A live, flippable GateCard: front = pitch, back = evidence. Used by the studio preview. */
export default function CardPreview({ card }: { card: Card }) {
  const [flipped, setFlipped] = useState(false);
  const cls = deriveClass(card.gates);
  const img = useDiagramUrl(card.diagrams[0], { id: card.id, parentId: card.lineage.parent?.id });
  const refd = card.claims.filter((c) => c.status === 'referenced').length;

  return (
    <div className={`gc${flipped ? ' is-flipped' : ''}`}>
      <div className="gc-inner">
        <div className="gc-face" aria-hidden={flipped} inert={flipped ? true : undefined}>
          <div className="gc-strip"><span>Draft, not reviewed</span><span>v{card.version}</span></div>
          <div className="plate" style={{ minHeight: '9rem' }}>
            {img ? <div className="plate-svg"><img src={img} alt={card.diagrams[0]?.alt ?? ''} /></div> : <div className="plate-missing">Add a diagram in the Diagrams section</div>}
          </div>
          <span className="verdict" data-class={cls} key={cls}>{CLASS_LABELS[cls]}</span>
          <h3>{card.title || 'Untitled invention'}</h3>
          <p className="small muted" style={{ margin: 0 }}>{card.tagline || 'Add a one-line tagline.'}</p>
          <GateRailView card={card} compact />
          {card.lineage.parent && <p className="xsmall muted" style={{ margin: 0 }}>Remix of {card.lineage.parent.title}, version {card.lineage.parent.version}, by {card.lineage.parent.authors.join(', ')}.</p>}
          <div className="btn-row" style={{ marginTop: 'auto' }}><button className="btn ghost small" type="button" onClick={() => setFlipped(true)}>Flip: evidence</button></div>
        </div>
        <div className="gc-face gc-back" aria-hidden={!flipped} inert={!flipped ? true : undefined}>
          <div className="gc-strip"><span>Evidence</span><span>{refd} of {card.claims.length} claims referenced</span></div>
          <p className="small" style={{ margin: 0 }}>{explainClass(card.gates)}</p>
          <ul className="small" style={{ margin: 0, paddingLeft: '1.1rem' }}>
            {GATE_KEYS.map((k) => <li key={k}><strong>{GATE_LABELS[k]}:</strong> {card.gates[k].reason || <span className="muted">no reason yet</span>}</li>)}
          </ul>
          <div className="btn-row" style={{ marginTop: 'auto' }}><button className="btn ghost small" type="button" onClick={() => setFlipped(false)}>Flip back</button></div>
        </div>
      </div>
    </div>
  );
}

export function Markdown({ text }: { text: string }) {
  return <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />;
}

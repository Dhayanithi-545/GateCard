import { useState } from 'react';

interface Props { svg: string; before: string; after: string; title: string }

/**
 * Before/after: drag the divider across the hero illustration. The left side
 * is "today" (drained of colour), the right side is the world with the idea.
 * The words come from the card's own problem and tagline; nothing is invented.
 */
export default function CompareSlider({ svg, before, after, title }: Props) {
  const [x, setX] = useState(50);
  return (
    <figure className="compare" style={{ margin: 0 }}>
      <div className="compare-stage">
        <div className="compare-layer compare-after" dangerouslySetInnerHTML={{ __html: svg }} aria-hidden="true" />
        <div className="compare-layer compare-before" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} dangerouslySetInnerHTML={{ __html: svg }} aria-hidden="true" />
        <div className="compare-divider" style={{ left: `${x}%` }} aria-hidden="true"><span /></div>
        <span className="compare-tag compare-tag-l">Today</span>
        <span className="compare-tag compare-tag-r">With {title}</span>
      </div>
      <label className="field" style={{ marginTop: 'var(--sp-3)' }}>
        <span className="sr-only">Compare today with the invention</span>
        <input type="range" min={0} max={100} value={x} onChange={(e) => setX(Number(e.target.value))} aria-valuetext={x < 50 ? 'Showing more of the invention' : 'Showing more of today'} />
      </label>
      <figcaption className="compare-text">
        <p><strong>Today.</strong> {before}</p>
        <p><strong>With it.</strong> {after}</p>
      </figcaption>
    </figure>
  );
}

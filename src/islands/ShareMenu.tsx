import { useEffect, useState } from 'react';
import { cardImageSvg, svgToPng } from '../lib/cardImage';
import type { Card } from '../lib/types';
import { toast } from '../lib/ui';

interface Props { card: Card; url: string }

/** Share a card: copy link, native share sheet, download a card image, print. */
export default function ShareMenu({ card, url }: Props) {
  const [busy, setBusy] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied.');
    } catch {
      toast('Copy failed. The address bar has the link.');
    }
  }
  async function native() {
    try {
      await navigator.share({ title: `${card.title} | GateCard`, text: card.tagline, url });
    } catch { /* cancelled */ }
  }
  async function image() {
    setBusy(true);
    try {
      const blob = await svgToPng(cardImageSvg(card), 1200, 630);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${card.id}.gatecard.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('Card image saved.');
    } catch {
      toast('Could not draw the image in this browser.');
    } finally {
      setBusy(false);
    }
  }
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare('share' in navigator), []);

  return (
    <div className="btn-row">
      <button className="btn ghost small" type="button" onClick={copy}>Copy link</button>
      {canShare && <button className="btn ghost small" type="button" onClick={native}>Share</button>}
      <button className={`btn ghost small${busy ? ' is-busy' : ''}`} type="button" onClick={image} disabled={busy}>{busy ? 'Drawing...' : 'Card image'}</button>
      <button className="btn ghost small" type="button" onClick={() => window.print()}>Print card</button>
    </div>
  );
}

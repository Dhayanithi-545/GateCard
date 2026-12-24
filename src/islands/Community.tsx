import { useEffect, useState } from 'react';
import { GateRailView } from './CardPreview';
import { getProviders } from '../lib/providers/index';
import type { CommunityCard } from '../lib/providers/types';
import { CLASS_LABELS } from '../lib/types';
import { baseHref } from '../lib/ui';

/** Community cards approved by moderators. Real data only; an honest empty state otherwise. */
export default function Community() {
  const [list, setList] = useState<CommunityCard[] | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    getProviders().then(async (p) => {
      if (!p.cloud) { setNote(p.cloudStatus === 'schema-missing' ? 'The community database is not set up yet.' : 'Community cards are unavailable right now.'); setList([]); return; }
      try { setList(await p.cloud.listCommunity()); } catch { setNote('Community cards could not be loaded.'); setList([]); }
    });
  }, []);
  if (list === null) return <p className="muted">Loading community cards...</p>;
  if (list.length === 0) return <p className="notice info">{note || 'No community cards have been approved yet. Yours could be the first: draft one in the studio and propose it.'}</p>;
  return (
    <ul className="tiles">
      {list.map((c) => (
        <li key={c.id} className="tile">
          <article className="tile-face tile-front" style={{ position: 'relative' }}>
            <span className="verdict" data-class={c.card.derivedClass}>{CLASS_LABELS[c.card.derivedClass]}</span>
            <h3><a href={baseHref(`studio/view/?community=${c.id}`)}>{c.card.title}</a></h3>
            <p className="tagline">{c.card.tagline}</p>
            <GateRailView card={c.card} compact />
            <p className="xsmall muted" style={{ margin: 0 }}>By @{c.ownerHandle}{c.card.lineage.parent ? `, remix of ${c.card.lineage.parent.title}` : ''}. Approved {new Date(c.publishedAt).toLocaleDateString()}.</p>
          </article>
        </li>
      ))}
    </ul>
  );
}

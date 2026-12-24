import { useEffect, useState } from 'react';
import { GateRailView, Markdown, useDiagramUrl } from './CardPreview';
import DiagramExplorer from './DiagramExplorer';
import GateSandbox from './GateSandbox';
import EnergyCalculator from './EnergyCalculator';
import CollectButton from './CollectButton';
import { decodeFragment } from '../lib/exchange';
import { explainClass } from '../lib/derive';
import { getProviders, local } from '../lib/providers/index';
import { createRemix } from '../lib/remix';
import { CLASS_LABELS, GATE_KEYS, GATE_LABELS, STATE_LABELS, type Card, type Diagram } from '../lib/types';
import { baseHref, toast } from '../lib/ui';

function Figure({ d, card }: { d: Diagram; card: Card }) {
  const url = useDiagramUrl(d, { id: card.id, parentId: card.lineage.parent?.id });
  return (
    <div style={{ marginTop: 'var(--sp-5)' }}>
      <DiagramExplorer svg={null} imageUrl={url} diagram={d} components={card.components} steps={card.steps} />
      <p className="figcaption"><strong>{d.title}.</strong> {d.caption}</p>
      {d.alt && <details className="alt-text"><summary>Text description</summary><p>{d.alt}</p></details>}
    </div>
  );
}

/**
 * Full view of a card that is not (yet) in the museum: a local draft (?id=),
 * a draft shared in the link (#card=), or an approved community card (?community=).
 * Always labelled as not reviewed by the curators unless it is community-approved.
 */
export default function DraftView() {
  const [card, setCard] = useState<Card | null>(null);
  const [origin, setOrigin] = useState<'local' | 'link' | 'community'>('local');
  const [owner, setOwner] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      const p = new URLSearchParams(location.search);
      const frag = new URLSearchParams(location.hash.slice(1)).get('card');
      try {
        if (frag) {
          const c = await decodeFragment(frag);
          if (!c) throw new Error('This share link is damaged, too large, or not a GateCard.');
          setCard(c); setOrigin('link');
        } else if (p.get('community')) {
          const { cloud } = await getProviders();
          const cc = cloud ? await cloud.getCommunity(p.get('community')!) : undefined;
          if (!cc) throw new Error('That community card is not available.');
          setCard(cc.card); setOrigin('community'); setOwner(cc.ownerHandle);
        } else if (p.get('id')) {
          const rec = await local.getDraft(p.get('id')!);
          if (!rec) throw new Error('That draft is not in this browser.');
          setCard(rec.card); setOrigin('local');
        } else throw new Error('Nothing to show.');
      } catch (e) { setErr((e as Error).message); }
    })();
  }, []);

  if (err) return <div className="notice danger"><p>{err}</p><a className="btn small" href={baseHref('studio/')}>Go to the studio</a></div>;
  if (!card) return <p className="muted">Loading...</p>;

  async function keep() {
    if (!card) return;
    const c = origin === 'link' ? { ...card } : createRemix(card);
    await local.saveDraft(c);
    location.href = baseHref(`studio/edit/?id=${c.id}`);
  }

  return (
    <article data-draft-view>
      <div className="badge-row">
        <span className="verdict" data-class={card.derivedClass}>{CLASS_LABELS[card.derivedClass]}</span>
        <span className="demo-badge">{origin === 'community' ? `Community card by @${owner}, approved by a moderator` : 'Draft: not reviewed by GateCard curators'}</span>
      </div>
      <h1>{card.title || 'Untitled draft'}</h1>
      <p className="tagline" style={{ fontSize: 'var(--fs-lg)', color: 'var(--c-ink-2)' }}>{card.tagline}</p>
      {card.lineage.parent && (
        <p className="notice info" data-lineage>Remix of <a href={baseHref(`cards/${card.lineage.parent.id}/`)}>{card.lineage.parent.title}</a>, version {card.lineage.parent.version}, by {card.lineage.parent.authors.join(', ')}.</p>
      )}
      <GateRailView card={card} />
      <p className="small muted" style={{ marginTop: 'var(--sp-3)' }}>{explainClass(card.gates)}</p>
      <div className="btn-row" style={{ marginTop: 'var(--sp-4)' }}>
        {origin === 'local' && <a className="btn" href={baseHref(`studio/edit/?id=${card.id}`)}>Edit</a>}
        {origin !== 'local' && <button className="btn" type="button" onClick={keep}>{origin === 'link' ? 'Save to my studio' : 'Remix this card'}</button>}
        <CollectButton itemRef={origin === 'community' ? `community:${new URLSearchParams(location.search).get('community')}` : `draft:${card.id}`} title={card.title || 'Untitled draft'} />
        <button className="btn ghost" type="button" onClick={() => { navigator.clipboard?.writeText(location.href).then(() => toast('Link copied.')); }}>Copy link</button>
      </div>

      <section className="card-section" style={{ marginTop: 'var(--sp-6)' }}>
        <h2>The problem</h2>
        <Markdown text={card.problem} />
        {card.users.length > 0 && <ul className="prose">{card.users.map((u) => <li key={u}>{u}</li>)}</ul>}
      </section>
      <section className="card-section">
        <h2>How it would work</h2>
        <Markdown text={card.principle} />
        {card.diagrams.map((d) => <Figure key={d.id} d={d} card={card} />)}
        {card.steps.length > 0 && <ol className="steps" style={{ marginTop: 'var(--sp-5)' }}>{card.steps.map((s, i) => <li key={i}><div><h3>{s.title}</h3><p>{s.text}</p></div></li>)}</ol>}
      </section>
      {card.components.length > 0 && (
        <section className="card-section">
          <h2>Components</h2>
          <div className="table-scroll"><table><thead><tr><th>Component</th><th>Material</th><th>Role</th></tr></thead><tbody>{card.components.map((c, i) => <tr key={i}><td>{c.name}</td><td>{c.material}</td><td>{c.role}</td></tr>)}</tbody></table></div>
        </section>
      )}
      <section className="card-section">
        <h2>The six gates</h2>
        <ul className="gate-details">
          {GATE_KEYS.map((k) => (
            <li key={k} className="gate-detail" data-state={card.gates[k].state}>
              <div><h3>{GATE_LABELS[k]}</h3><span className="chip conf">{STATE_LABELS[card.gates[k].state]}</span></div>
              <div><p>{card.gates[k].reason || <span className="muted">No reason given yet.</span>}</p>{card.gates[k].claimIds.length > 0 && <p className="xsmall muted">Evidence: {card.gates[k].claimIds.join(', ')}</p>}</div>
            </li>
          ))}
        </ul>
        <div style={{ marginTop: 'var(--sp-5)' }}><GateSandbox gates={card.gates} title={card.title || 'this draft'} /></div>
      </section>
      <section className="card-section">
        <h2>Evidence ledger</h2>
        {card.claims.length === 0 ? <p className="muted">No claims yet.</p> : (
          <ol className="ledger">
            {card.claims.map((c) => (
              <li key={c.id} className="claim" id={`claim-${c.id}`}>
                <span className="claim-id">{c.id}</span>
                <div>
                  <p>{c.text}</p>
                  <div className="claim-meta">{c.status === 'referenced' ? <span className="chip ref">Referenced</span> : <span className="chip hyp">Unverified hypothesis</span>}<span className="chip conf">Confidence: {c.confidence}</span>{c.refs.map((r) => { const ref = card.references.find((x) => x.id === r); return ref ? <a key={r} href={ref.url} rel="noopener noreferrer nofollow ugc" target="_blank">{ref.title || r}</a> : null; })}</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      {card.energyBudget && (
        <section className="card-section"><h2>{card.energyBudget.title}</h2><EnergyCalculator budget={card.energyBudget} claims={card.claims} /></section>
      )}
      <section className="card-section">
        <h2>Licence and history</h2>
        <p className="small">By {card.authors.map((a) => a.name).join(', ')}. <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="license noopener noreferrer">CC BY-SA 4.0</a>.</p>
        <ul className="small">{card.versions.map((v) => <li key={v.version}>v{v.version}, {v.date}: {v.summary}</li>)}</ul>
      </section>
    </article>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import CardPreview, { Markdown } from './CardPreview';
import AiCoInventor from './AiCoInventor';
import { deriveClass } from '../lib/derive';
import { validateCard } from '../lib/validate';
import { blankCard, bumpVersion, createRemix, slugify } from '../lib/remix';
import { encodeFragment } from '../lib/exchange';
import { getProviders, local } from '../lib/providers/index';
import { reencodeImage, ImageRejected, cleanText } from '../lib/sanitize';
import { ROOMS } from '../data/collections';
import { aiAvailable } from '../lib/ai';
import { signInHref } from '../lib/auth';
import { baseHref, downloadText, toast } from '../lib/ui';
import {
  CLAIM_STATUSES, COMPLEXITIES, CONFIDENCES, GATE_KEYS, GATE_LABELS, GATE_QUESTIONS, GATE_STATES, STATE_LABELS,
  type Card, type Claim, type Component, type GateKey, type Reference, type Step,
} from '../lib/types';

type Status = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string };

function useDebounced(fn: () => void, deps: unknown[], ms = 600) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(fn, ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Reorderable list with drag and drop (mouse, touch via pointer) plus keyboard move buttons. */
function Reorder<T>({ items, onChange, render, label, make }: { items: T[]; onChange: (v: T[]) => void; render: (item: T, set: (v: T) => void, i: number) => React.ReactNode; label: string; make: () => T }) {
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = items.slice();
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    onChange(next);
  };
  return (
    <div className="stack">
      {items.length === 0 && <p className="small muted">Nothing yet.</p>}
      {items.map((it, i) => (
        <div
          key={i}
          className={`row-item${drag === i ? ' dragging' : ''}${over === i && drag !== null && drag !== i ? ' drop-target' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(i); }}
          onDrop={(e) => { e.preventDefault(); if (drag !== null) move(drag, i); setDrag(null); setOver(null); }}
        >
          <button
            type="button"
            className="drag-handle"
            draggable
            onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
            onDragEnd={() => { setDrag(null); setOver(null); }}
            onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); move(i, i - 1); } if (e.key === 'ArrowDown') { e.preventDefault(); move(i, i + 1); } }}
            aria-label={`Reorder ${label} ${i + 1}. Drag, or use the up and down arrow keys.`}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
          </button>
          <div className="row-fields">{render(it, (v) => { const n = items.slice(); n[i] = v; onChange(n); }, i)}</div>
          <div className="row-tools">
            <button type="button" className="icon-btn" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move ${label} ${i + 1} up`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2" /></svg></button>
            <button type="button" className="icon-btn" onClick={() => move(i, i + 1)} disabled={i === items.length - 1} aria-label={`Move ${label} ${i + 1} down`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" /></svg></button>
            <button type="button" className="icon-btn" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Remove ${label} ${i + 1}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" /></svg></button>
          </div>
        </div>
      ))}
      <button type="button" className="btn ghost small" onClick={() => onChange([...items, make()])}>Add {label}</button>
    </div>
  );
}

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

export default function Editor() {
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [card, setCard] = useState<Card>(() => blankCard());
  const [saved, setSaved] = useState<string>('');
  const [preview, setPreview] = useState<'card' | 'principle'>('card');
  const [ai, setAi] = useState(false);
  const [milestone, setMilestone] = useState('');
  const [cloudSignedOut, setCloudSignedOut] = useState(false);
  const loaded = useRef(false);

  // Load: ?id= existing draft, ?remix= curated card, or a new blank draft.
  useEffect(() => {
    (async () => {
      const p = new URLSearchParams(location.search);
      const id = p.get('id');
      const remix = p.get('remix');
      try {
        if (id) {
          const rec = await local.getDraft(id);
          if (!rec) throw new Error('That draft is not in this browser. Import it from the studio first.');
          setCard(rec.card);
        } else if (remix && /^[a-z0-9-]{1,80}$/.test(remix)) {
          const res = await fetch(baseHref(`cards/${remix}/card.json`));
          if (!res.ok) throw new Error('Could not load the card to remix.');
          const parent = (await res.json()) as Card;
          const c = createRemix(parent);
          await local.saveDraft(c);
          setCard(c);
          history.replaceState(null, '', `${location.pathname}?id=${c.id}`);
          toast(`Remixing "${parent.title}". Attribution is locked to the original.`);
        } else {
          const c = blankCard();
          setCard(c);
        }
        loaded.current = true;
        setStatus({ kind: 'ready' });
      } catch (e) {
        setStatus({ kind: 'error', message: (e as Error).message });
      }
    })();
    aiAvailable().then(setAi);
    getProviders().then((p) => setCloudSignedOut(!!p.cloud && !p.signedIn));
  }, []);

  // Autosave to this browser.
  useDebounced(() => {
    if (!loaded.current) return;
    local.saveDraft(card).then(() => {
      setSaved(new Date().toLocaleTimeString());
      if (!new URLSearchParams(location.search).get('id')) history.replaceState(null, '', `${location.pathname}?id=${card.id}`);
    }).catch(() => toast('Could not save in this browser (storage may be blocked).'));
  }, [card]);

  const set = <K extends keyof Card>(k: K, v: Card[K]) => setCard((c) => ({ ...c, [k]: v, derivedClass: k === 'gates' ? deriveClass(v as Card['gates']) : c.derivedClass }));
  const strict = useMemo(() => validateCard({ ...card, status: 'community-accepted' }, 'strict'), [card]);
  const claimIds = card.claims.map((c) => c.id);

  async function onImage(file: File | undefined) {
    if (!file) return;
    try {
      const blob = await reencodeImage(file);
      const { id } = await local.putImage(blob);
      const d = { id: `fig-${card.diagrams.length + 1}`, kind: 'labelled' as const, title: card.title || 'Diagram', caption: '', alt: '', imageId: id };
      set('diagrams', [...card.diagrams, d]);
      toast('Image re-encoded and stored in this browser. Add a text description.');
    } catch (e) {
      toast(e instanceof ImageRejected ? e.message : 'That image could not be used.');
    }
  }

  async function propose() {
    await local.saveDraft(card);
    if (!strict.ok) { toast('Fix the items in the checklist before proposing.'); document.getElementById('checklist')?.focus(); return; }
    const { cloud, signedIn } = await getProviders();
    try {
      if (cloud && signedIn) {
        await cloud.saveDraft(card);
        const r = await cloud.submitDraft(card.id);
        await local.saveDraft(card, 'pending');
        toast(r.message);
      } else {
        const r = await local.submitDraft(card.id);
        if (r.url) window.open(r.url, '_blank', 'noopener,noreferrer');
        toast(r.message);
      }
    } catch (e) {
      toast((e as Error).message);
    }
  }

  async function share() {
    const frag = await encodeFragment(card);
    if (!frag) { toast('This draft is too large for a link. Export the file instead.'); return; }
    const url = `${location.origin}${baseHref('studio/view/')}#card=${frag}`;
    try { await navigator.clipboard.writeText(url); toast('Share link copied. The draft travels inside the link; no server sees it.'); } catch { prompt('Copy this link', url); }
  }

  if (status.kind === 'loading') return <p className="muted">Opening the studio...</p>;
  if (status.kind === 'error') return <div className="notice danger"><p>{status.message}</p><a className="btn small" href={baseHref('studio/')}>Back to the studio</a></div>;

  return (
    <div className="studio-grid">
      <form className="editor" onSubmit={(e) => e.preventDefault()} aria-label="GateCard editor">
        {card.lineage.parent && (
          <p className="notice info">Remix of <a href={baseHref(`cards/${card.lineage.parent.id}/`)}>{card.lineage.parent.title}</a>, version {card.lineage.parent.version}, by {card.lineage.parent.authors.join(', ')}. This attribution stays with your card.</p>
        )}

        {ai && <AiCoInventor card={card} onApply={(patch) => setCard((c) => ({ ...c, ...patch, derivedClass: deriveClass((patch.gates ?? c.gates)) }))} />}

        <details className="editor-section" open>
          <summary>Basics</summary>
          <div className="editor-body">
            <label className="field"><span className="label">Title</span><input type="text" value={card.title} maxLength={120} onChange={(e) => set('title', cleanText(e.target.value, 120))} placeholder="The Fog Shelter" /></label>
            <label className="field"><span className="label">Tagline</span><input type="text" value={card.tagline} maxLength={160} onChange={(e) => set('tagline', cleanText(e.target.value, 160))} placeholder="One sentence a visitor remembers" /></label>
            <label className="field"><span className="label">Your name, as author</span><input type="text" value={card.authors[0]?.name ?? ''} maxLength={80} onChange={(e) => { const name = cleanText(e.target.value, 80); set('authors', [{ name, handle: slugify(name || 'you', 40) }]); }} /><span className="hint">Shown on the card. Use a name you are happy to publish under CC BY-SA 4.0.</span></label>
            <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="label">Halls (up to two)</legend>
              <div className="filters" style={{ margin: 0 }}>
                {ROOMS.map((r) => {
                  const on = card.collections.includes(r.id);
                  return <button key={r.id} type="button" className="filter-chip" aria-pressed={on} onClick={() => set('collections', on ? card.collections.filter((x) => x !== r.id) : [...card.collections, r.id].slice(-2))}>{r.title}</button>;
                })}
              </div>
            </fieldset>
            <label className="field"><span className="label">Tags</span><input type="text" value={card.tags.join(', ')} onChange={(e) => set('tags', e.target.value.split(',').map((t) => cleanText(t.trim(), 40)).filter(Boolean).slice(0, 12))} placeholder="water, passive, street furniture" /><span className="hint">Comma separated.</span></label>
            <label className="field"><span className="label">Complexity</span>
              <select value={card.complexity} onChange={(e) => set('complexity', e.target.value as Card['complexity'])}>{COMPLEXITIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
            </label>
          </div>
        </details>

        <details className="editor-section" open>
          <summary>Problem and principle</summary>
          <div className="editor-body">
            <label className="field"><span className="label">The problem</span><textarea value={card.problem} maxLength={6000} onChange={(e) => set('problem', e.target.value)} /><span className="hint">Markdown: **bold**, *italic*, lists and links. No HTML.</span></label>
            <label className="field"><span className="label">Who would use it (one per line)</span><textarea value={card.users.join('\n')} onChange={(e) => set('users', lines(e.target.value).slice(0, 12))} /></label>
            <label className="field"><span className="label">How it would work</span><textarea value={card.principle} maxLength={6000} onChange={(e) => set('principle', e.target.value)} style={{ minHeight: '9rem' }} /></label>
            <div className="btn-row"><button type="button" className="btn ghost small" onClick={() => setPreview(preview === 'principle' ? 'card' : 'principle')}>{preview === 'principle' ? 'Show the card preview' : 'Preview the text'}</button></div>
          </div>
        </details>

        <details className="editor-section">
          <summary>Components <span className="xsmall muted">{card.components.length}</span></summary>
          <div className="editor-body">
            <Reorder<Component> label="component" items={card.components} onChange={(v) => set('components', v)} make={() => ({ name: '', material: '', role: '' })} render={(c, setC) => (
              <>
                <input type="text" aria-label="Component name" placeholder="Name" value={c.name} onChange={(e) => setC({ ...c, name: cleanText(e.target.value, 80) })} />
                <input type="text" aria-label="Material" placeholder="Material" value={c.material} onChange={(e) => setC({ ...c, material: cleanText(e.target.value, 120) })} />
                <input type="text" aria-label="Role" placeholder="What it does" value={c.role} onChange={(e) => setC({ ...c, role: cleanText(e.target.value, 200) })} />
              </>
            )} />
          </div>
        </details>

        <details className="editor-section">
          <summary>Steps <span className="xsmall muted">{card.steps.length}</span></summary>
          <div className="editor-body">
            <Reorder<Step> label="step" items={card.steps} onChange={(v) => set('steps', v)} make={() => ({ title: '', text: '' })} render={(s, setS) => (
              <>
                <input type="text" aria-label="Step title" placeholder="Step title" value={s.title} onChange={(e) => setS({ ...s, title: cleanText(e.target.value, 100) })} />
                <textarea aria-label="Step text" placeholder="What happens" value={s.text} onChange={(e) => setS({ ...s, text: e.target.value.slice(0, 1200) })} style={{ minHeight: '4rem' }} />
              </>
            )} />
          </div>
        </details>

        <details className="editor-section">
          <summary>Diagrams <span className="xsmall muted">{card.diagrams.length}</span></summary>
          <div className="editor-body">
            <p className="small muted" style={{ margin: 0 }}>Technical drawings, sketches or exploded views. PNG, JPEG or WebP up to 5 MB. Every image is re-encoded in your browser, which strips hidden data. SVG is not accepted because it can carry script.</p>
            <label
              className="dropzone"
              onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('over'); }}
              onDragLeave={(e) => e.currentTarget.classList.remove('over')}
              onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('over'); onImage(e.dataTransfer.files[0]); }}
            >
              Drop an image here, or choose a file
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => onImage(e.target.files?.[0])} />
            </label>
            {card.diagrams.map((d, i) => (
              <div className="row-item" key={d.id + i} style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
                <div className="row-fields">
                  <strong className="small">{d.src ? `From the original card: ${d.title}` : `Figure ${i + 1}`}</strong>
                  <input type="text" aria-label="Diagram title" placeholder="Title" value={d.title} onChange={(e) => { const n = card.diagrams.slice(); n[i] = { ...d, title: cleanText(e.target.value, 120) }; set('diagrams', n); }} />
                  <input type="text" aria-label="Caption" placeholder="Caption" value={d.caption} onChange={(e) => { const n = card.diagrams.slice(); n[i] = { ...d, caption: cleanText(e.target.value, 300) }; set('diagrams', n); }} />
                  <textarea aria-label="Text description (required)" placeholder="Describe the diagram for people who cannot see it (required)" value={d.alt} onChange={(e) => { const n = card.diagrams.slice(); n[i] = { ...d, alt: e.target.value.slice(0, 1500) }; set('diagrams', n); }} style={{ minHeight: '4rem' }} />
                  <select aria-label="Kind" value={d.kind} onChange={(e) => { const n = card.diagrams.slice(); n[i] = { ...d, kind: e.target.value as typeof d.kind }; set('diagrams', n); }}>
                    <option value="labelled">Labelled drawing</option><option value="exploded">Exploded view</option><option value="steps">Step sequence</option>
                  </select>
                </div>
                <button type="button" className="icon-btn" aria-label={`Remove figure ${i + 1}`} onClick={() => set('diagrams', card.diagrams.filter((_, j) => j !== i))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" /></svg></button>
              </div>
            ))}
          </div>
        </details>

        <details className="editor-section">
          <summary>Evidence ledger <span className="xsmall muted">{card.claims.length} claims, {card.references.length} sources</span></summary>
          <div className="editor-body">
            <h3 className="label" style={{ margin: 0 }}>Sources</h3>
            <Reorder<Reference> label="source" items={card.references} onChange={(v) => set('references', v)} make={() => ({ id: `r${card.references.length + 1}`, title: '', publisher: '', url: 'https://', accessed: new Date().toISOString().slice(0, 10) })} render={(r, setR) => (
              <>
                <input type="text" aria-label="Source id" value={r.id} onChange={(e) => setR({ ...r, id: slugify(e.target.value, 40) })} />
                <input type="text" aria-label="Source title" placeholder="Title" value={r.title} onChange={(e) => setR({ ...r, title: cleanText(e.target.value, 300) })} />
                <input type="text" aria-label="Publisher" placeholder="Publisher or journal" value={r.publisher} onChange={(e) => setR({ ...r, publisher: cleanText(e.target.value, 200) })} />
                <input type="url" aria-label="Link" placeholder="https://" value={r.url} onChange={(e) => setR({ ...r, url: e.target.value.trim().slice(0, 2000) })} />
              </>
            )} />
            <h3 className="label" style={{ margin: 0 }}>Claims</h3>
            <p className="xsmall muted" style={{ margin: 0 }}>A claim is any factual statement. Cite a source, or mark it an unverified hypothesis and say how confident you are.</p>
            <Reorder<Claim> label="claim" items={card.claims} onChange={(v) => set('claims', v)} make={() => ({ id: `c${card.claims.length + 1}`, text: '', status: 'unverified-hypothesis', confidence: 'low', refs: [] })} render={(c, setC) => (
              <>
                <input type="text" aria-label="Claim id" value={c.id} onChange={(e) => setC({ ...c, id: slugify(e.target.value, 40) })} />
                <textarea aria-label="Claim" placeholder="Water heating uses most of a washing machine's energy." value={c.text} onChange={(e) => setC({ ...c, text: e.target.value.slice(0, 600) })} style={{ minHeight: '3.5rem' }} />
                <div className="btn-row">
                  <select aria-label="Status" value={c.status} onChange={(e) => setC({ ...c, status: e.target.value as Claim['status'] })}>{CLAIM_STATUSES.map((s) => <option key={s} value={s}>{s === 'referenced' ? 'Referenced' : 'Unverified hypothesis'}</option>)}</select>
                  <select aria-label="Confidence" value={c.confidence} onChange={(e) => setC({ ...c, confidence: e.target.value as Claim['confidence'] })}>{CONFIDENCES.map((s) => <option key={s} value={s}>{s} confidence</option>)}</select>
                </div>
                {card.references.length > 0 && (
                  <div className="filters" style={{ margin: 0 }} role="group" aria-label="Cited sources">
                    {card.references.map((r) => { const on = c.refs.includes(r.id); return <button key={r.id} type="button" className="filter-chip" aria-pressed={on} onClick={() => setC({ ...c, refs: on ? c.refs.filter((x) => x !== r.id) : [...c.refs, r.id], status: !on ? 'referenced' : c.status })}>{r.id}</button>; })}
                  </div>
                )}
              </>
            )} />
          </div>
        </details>

        <details className="editor-section" open>
          <summary>The six gates</summary>
          <div className="editor-body gate-editor">
            <p className="small muted" style={{ margin: 0 }}>Set each gate from the evidence. The verdict is derived for you; you cannot pick it.</p>
            {GATE_KEYS.map((k) => {
              const g = card.gates[k];
              const setG = (v: Partial<typeof g>) => set('gates', { ...card.gates, [k]: { ...g, ...v } });
              return (
                <div className="gate-edit-row" key={k}>
                  <div><strong className="small">{GATE_LABELS[k]}</strong><p className="xsmall muted" style={{ margin: 0 }}>{GATE_QUESTIONS[k]}</p></div>
                  <div className="stack">
                    <div className="seg" role="group" aria-label={`${GATE_LABELS[k]} state`}>
                      {GATE_STATES.map((s) => <button key={s} type="button" data-v={s} aria-pressed={g.state === s} onClick={() => setG({ state: s })}>{STATE_LABELS[s]}</button>)}
                    </div>
                    <input type="text" aria-label={`${GATE_LABELS[k]} reason`} placeholder="One-line reason" value={g.reason} onChange={(e) => setG({ reason: cleanText(e.target.value, 300) })} />
                    {claimIds.length > 0 && (
                      <div className="filters" style={{ margin: 0 }} role="group" aria-label={`Claims cited by ${GATE_LABELS[k]}`}>
                        {claimIds.map((id) => { const on = g.claimIds.includes(id); return <button key={id} type="button" className="filter-chip" aria-pressed={on} onClick={() => setG({ claimIds: on ? g.claimIds.filter((x) => x !== id) : [...g.claimIds, id] })}>{id}</button>; })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </details>

        <details className="editor-section">
          <summary>Limits, prototype path, relatives</summary>
          <div className="editor-body">
            <label className="field"><span className="label">Limitations (one per line)</span><textarea value={card.limitations.join('\n')} onChange={(e) => set('limitations', lines(e.target.value).slice(0, 20))} /></label>
            <label className="field"><span className="label">The smallest useful experiment</span><textarea value={card.smallestExperiment} maxLength={600} onChange={(e) => set('smallestExperiment', e.target.value)} /></label>
            <label className="field"><span className="label">Search terms for live research (one per line)</span><textarea value={card.concepts.join('\n')} onChange={(e) => set('concepts', lines(e.target.value).slice(0, 6))} style={{ minHeight: '3.5rem' }} /></label>
          </div>
        </details>
      </form>

      <aside className="studio-preview" aria-label="Live preview">
        {preview === 'principle' ? <div className="panel"><h3>{card.title || 'Untitled'}</h3><Markdown text={card.problem} /><Markdown text={card.principle} /></div> : <CardPreview card={card} />}
        <div className="panel" style={{ marginTop: 'var(--sp-4)' }}>
          <h3 style={{ fontSize: 'var(--fs-md)', fontFamily: 'var(--font-body)', fontWeight: 700 }} id="checklist" tabIndex={-1}>Before proposing</h3>
          {strict.ok ? <p className="small good" style={{ margin: 0 }}>Ready to propose to the curators.</p> : (
            <ul className="check-list">{strict.errors.slice(0, 8).map((e) => <li key={e} className="bad">{e}</li>)}{strict.errors.length > 8 && <li className="muted">and {strict.errors.length - 8} more</li>}</ul>
          )}
          <p className="xsmall muted" style={{ marginTop: 'var(--sp-3)' }}>{saved ? `Saved in this browser at ${saved}.` : 'Changes save automatically in this browser.'}</p>
          {cloudSignedOut && <p className="small" style={{ margin: '0 0 var(--sp-2)' }} data-signin-prompt><a href={signInHref()}>Sign in</a> to propose straight to the moderators, or propose through GitHub without an account.</p>}
          <div className="btn-row">
            <button type="button" className="btn small" onClick={propose}>Propose to the curators</button>
            <a className="btn ghost small" href={baseHref(`studio/view/?id=${card.id}`)}>Open full view</a>
            <button type="button" className="btn ghost small" onClick={share}>Copy share link</button>
            <button type="button" className="btn ghost small" onClick={() => downloadText(`${card.id}.gatecard.json`, JSON.stringify({ format: 'gatecard-bundle', formatVersion: 1, exportedAt: new Date().toISOString(), drafts: [{ card, state: 'draft', updatedAt: new Date().toISOString() }], collections: [], watch: [], images: [] }, null, 2))}>Export this card</button>
          </div>
          <div className="btn-row" style={{ marginTop: 'var(--sp-3)' }}>
            <input type="text" aria-label="What changed in this version" placeholder="What changed? (for version history)" value={milestone} onChange={(e) => setMilestone(e.target.value)} style={{ flex: 1 }} />
            <button type="button" className="btn ghost small" onClick={() => { setCard((c) => bumpVersion(c, milestone)); setMilestone(''); toast('New version recorded.'); }}>Save as v{card.version + 1}</button>
          </div>
        </div>
      </aside>
    </div>
  );
}

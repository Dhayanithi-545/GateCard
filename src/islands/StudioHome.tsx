import { useEffect, useRef, useState } from 'react';
import { getProviders, local, type ProviderState } from '../lib/providers/index';
import { now, uid } from '../lib/providers/local';
import { makeBundle, parseBundle, type BundleImage } from '../lib/exchange';
import { CLASS_LABELS } from '../lib/types';
import type { Collection, DraftRecord, WatchItem } from '../lib/providers/types';
import { baseHref, downloadText, prefersReducedMotion, toast } from '../lib/ui';

async function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
}
async function dataUrlToBlob(u: string): Promise<Blob> {
  return (await fetch(u)).blob();
}

function refHref(ref: string) {
  const [kind, id] = ref.split(':');
  if (kind === 'editorial') return baseHref(`cards/${id}/`);
  if (kind === 'draft') return baseHref(`studio/view/?id=${id}`);
  return baseHref(`community/view/?id=${id}`);
}

/** A shelf of collected cards. Cards drop in with a little spring, and lean when you point at them. */
function Shelf({ col, onChange, onDelete }: { col: Collection; onChange: (c: Collection) => void; onDelete: () => void }) {
  const row = useRef<HTMLUListElement>(null);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const items = Array.from(row.current?.querySelectorAll<HTMLElement>('[data-ref]') ?? []);
    items.forEach((el, i) => {
      const r = el.dataset.ref!;
      if (seen.current.has(r)) return;
      seen.current.add(r);
      if (prefersReducedMotion()) return;
      el.animate(
        [{ transform: 'translateY(-60px) rotate(-8deg)', opacity: 0 }, { transform: 'translateY(6px) rotate(2deg)', opacity: 1, offset: 0.7 }, { transform: 'translateY(0) rotate(0)', opacity: 1 }],
        { duration: 620, delay: i * 70, easing: 'cubic-bezier(0.3, 1.4, 0.5, 1)', fill: 'backwards' },
      );
    });
  }, [col.items.length]);

  return (
    <section className="shelf" aria-labelledby={`shelf-${col.id}`}>
      <div className="shelf-head">
        <input className="shelf-title" id={`shelf-${col.id}`} aria-label="Collection name" value={col.title} maxLength={120} onChange={(e) => onChange({ ...col, title: e.target.value })} />
        <span className="xsmall muted">{col.items.length} {col.items.length === 1 ? 'card' : 'cards'}</span>
        <button type="button" className="btn ghost small" onClick={() => { if (confirm(`Delete the collection "${col.title}"? The cards themselves are not deleted.`)) onDelete(); }}>Delete</button>
      </div>
      {col.items.length === 0 ? <p className="small muted">Empty. Use Collect on any card.</p> : (
        <ul className="shelf-row" ref={row}>
          {col.items.map((it) => (
            <li key={it.ref} data-ref={it.ref} className="shelf-card">
              <a href={refHref(it.ref)}>{it.title}</a>
              <span className="xsmall muted">{it.ref.startsWith('editorial:') ? 'Exhibit' : it.ref.startsWith('draft:') ? 'Your draft' : 'Community'}</span>
              <button type="button" className="shelf-remove" aria-label={`Remove ${it.title} from ${col.title}`} onClick={() => onChange({ ...col, items: col.items.filter((x) => x.ref !== it.ref) })}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="shelf-plank" aria-hidden="true" />
    </section>
  );
}

export default function StudioHome() {
  const [drafts, setDrafts] = useState<DraftRecord[] | null>(null);
  const [cols, setCols] = useState<Collection[]>([]);
  const [watch, setWatch] = useState<WatchItem[]>([]);
  const [report, setReport] = useState<{ ok: string[]; errors: string[] } | null>(null);
  const [prov, setProv] = useState<ProviderState | null>(null);
  const [email, setEmail] = useState('');
  const [user, setUser] = useState<{ email?: string; handle?: string; isModerator?: boolean } | null>(null);
  const [storageOk, setStorageOk] = useState(true);

  async function reload() {
    try {
      const [d, c, w] = await Promise.all([local.listDrafts(), local.listCollections(), local.listWatch()]);
      setDrafts(d); setCols(c); setWatch(w);
    } catch {
      setStorageOk(false);
      setDrafts([]);
    }
  }
  useEffect(() => {
    reload();
    getProviders().then(async (p) => { setProv(p); if (p.cloud && p.signedIn) setUser(await p.cloud.user()); });
    const on = () => reload();
    window.addEventListener('gatecard:changed', on);
    return () => window.removeEventListener('gatecard:changed', on);
  }, []);

  async function exportAll() {
    const ds = await local.listDrafts();
    const ids = new Set(ds.flatMap((d) => d.card.diagrams.map((x) => x.imageId).filter((x): x is string => !!x)));
    const images: BundleImage[] = [];
    for (const id of ids) { const im = await local.getImage(id); if (im) images.push({ id, dataUrl: await blobToDataUrl(im.blob) }); }
    const bundle = makeBundle(ds, await local.listCollections(), await local.listWatch(), images);
    downloadText(`gatecard-studio-${new Date().toISOString().slice(0, 10)}.gatecard.json`, JSON.stringify(bundle, null, 2));
    toast('Exported everything in your studio.');
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { setReport({ ok: [], errors: ['The file is larger than 8 MB.'] }); return; }
    const r = parseBundle(await file.text());
    const ok: string[] = [];
    for (const im of r.images) {
      try {
        const blob = await dataUrlToBlob(im.dataUrl);
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)) continue;
        await local.putImageWithId({ id: im.id, blob, type: blob.type, createdAt: now() });
      } catch { r.errors.push(`Image ${im.id} could not be restored.`); }
    }
    for (const d of r.drafts) { await local.saveDraft(d.card, d.state); ok.push(`Draft: ${d.card.title || d.card.id}`); }
    for (const c of r.collections) { await local.saveCollection(c); ok.push(`Collection: ${c.title}`); }
    for (const w of r.watch) await local.watch(w);
    setReport({ ok, errors: r.errors });
    reload();
  }

  async function newCollection() {
    await local.saveCollection({ id: uid('col-'), title: 'New collection', description: '', items: [], created: now(), updated: now() });
  }

  const cloudNote: Record<string, string> = {
    off: 'Accounts are not configured on this site. Everything is saved in this browser; export a file to move it.',
    'schema-missing': 'Accounts are configured but the database is not set up yet. Your work is saved in this browser meanwhile.',
    unreachable: 'The account service did not answer. Your work is saved in this browser meanwhile.',
    'signed-out': 'Sign in to propose cards directly, keep drafts in your account, comment and follow.',
    ready: 'Signed in.',
  };

  return (
    <div className="stack" style={{ gap: 'var(--sp-7)' }}>
      {!storageOk && <p className="notice danger">This browser is blocking local storage (private mode or strict settings), so drafts cannot be saved here.</p>}

      <section aria-labelledby="drafts-h">
        <div className="section-head"><h2 id="drafts-h">Your drafts and remixes</h2><a className="btn" href={baseHref('studio/edit/')}>New draft</a></div>
        {drafts === null ? <p className="muted">Loading...</p> : drafts.length === 0 ? (
          <p className="notice info">No drafts yet. Start one, or open any exhibit and press Remix.</p>
        ) : (
          <ul className="drafts" data-drafts>
            {drafts.map((d) => (
              <li className="draft-row" key={d.card.id} data-draft-id={d.card.id}>
                <div>
                  <h3>{d.card.title || 'Untitled draft'}</h3>
                  <div className="lineage">
                    <span className="verdict" data-class={d.card.derivedClass}>{CLASS_LABELS[d.card.derivedClass]}</span>
                    <span>v{d.card.version}</span>
                    <span>{d.state === 'draft' ? 'Draft' : d.state === 'proposed' ? 'Proposed on GitHub' : d.state === 'pending' ? 'Awaiting moderation' : d.state}</span>
                    {d.card.lineage.parent && <span data-lineage>Remix of <a href={baseHref(`cards/${d.card.lineage.parent.id}/`)}>{d.card.lineage.parent.title}</a> v{d.card.lineage.parent.version}</span>}
                  </div>
                </div>
                <div className="btn-row">
                  <a className="btn small" href={baseHref(`studio/edit/?id=${d.card.id}`)}>Edit</a>
                  <a className="btn ghost small" href={baseHref(`studio/view/?id=${d.card.id}`)}>View</a>
                  <button type="button" className="btn ghost small" onClick={async () => { if (confirm(`Delete "${d.card.title || 'this draft'}" from this browser?`)) await local.deleteDraft(d.card.id); }}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="collections-h" id="collections">
        <div className="section-head"><h2 id="collections-h">Your cabinet</h2><button type="button" className="btn ghost" onClick={newCollection}>New collection</button></div>
        {cols.length === 0 ? <p className="notice info">Nothing collected yet. Press Collect on any exhibit and it lands on a shelf here.</p> : (
          <div className="stack" style={{ gap: 'var(--sp-6)' }}>
            {cols.map((c) => <Shelf key={c.id} col={c} onChange={(n) => local.saveCollection(n)} onDelete={() => local.deleteCollection(c.id)} />)}
          </div>
        )}
      </section>

      {watch.length > 0 && (
        <section aria-labelledby="watch-h">
          <h2 id="watch-h">Watching</h2>
          <ul className="live-list">{watch.map((w) => <li key={w.ref}>{w.title} <button className="btn ghost small" type="button" onClick={() => local.unwatch(w.ref)}>Stop watching</button></li>)}</ul>
        </section>
      )}

      <section aria-labelledby="move-h">
        <h2 id="move-h">Move your work</h2>
        <p className="muted measure">Everything above lives in this browser. Export a <code>.gatecard.json</code> file to back it up, hand it to a teacher, or move to another device. Imports are checked before anything is saved.</p>
        <div className="btn-row">
          <button type="button" className="btn" onClick={exportAll} data-export>Export everything</button>
          <label className="btn ghost">Import a file<input type="file" accept=".json,application/json" className="sr-only" data-import onChange={(e) => importFile(e.target.files?.[0])} /></label>
          <button type="button" className="btn danger" onClick={async () => { if (confirm('Erase every draft, collection and image stored by GateCard in this browser? Export first if you want to keep them.')) { await local.clearAll(); toast('Studio cleared.'); } }}>Erase this browser's studio</button>
        </div>
        {report && (
          <div className={`notice ${report.errors.length ? 'danger' : 'ok'}`} role="status" style={{ marginTop: 'var(--sp-4)' }} data-import-report>
            <p style={{ margin: 0 }}><strong>{report.ok.length} items imported.</strong> {report.errors.length ? `${report.errors.length} problems:` : ''}</p>
            {report.errors.length > 0 && <ul style={{ margin: 0 }}>{report.errors.slice(0, 10).map((e) => <li key={e}>{e}</li>)}</ul>}
          </div>
        )}
      </section>

      <section aria-labelledby="account-h" id="account">
        <h2 id="account-h">Account</h2>
        <p className="muted measure">{prov ? cloudNote[prov.cloudStatus] : 'Checking...'}</p>
        {prov?.cloud && !prov.signedIn && (
          <div className="stack measure">
            <p className="small" style={{ margin: 0 }}>You can also use the <a href={baseHref('account/?next=' + encodeURIComponent(baseHref('studio/')))}>sign-in page</a>.</p>
            <form className="btn-row" onSubmit={async (e) => { e.preventDefault(); try { await prov.cloud!.signInWithEmail(email, location.href); toast('Check your email for a sign-in link.'); } catch (err) { toast((err as Error).message); } }}>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.org" aria-label="Email address" style={{ flex: 1, minWidth: '12rem' }} />
              <button className="btn" type="submit">Email me a link</button>
            </form>
            <button className="btn ghost" type="button" onClick={() => prov.cloud!.signInWithGitHub(location.href).catch((err) => toast((err as Error).message))}>Sign in with GitHub</button>
          </div>
        )}
        {prov?.signedIn && user && (
          <div className="btn-row">
            <span>Signed in as {user.handle ? `@${user.handle}` : user.email}.</span>
            {user.isModerator && <a className="btn ghost small" href={baseHref('moderation/')}>Moderation queue</a>}
            <button className="btn ghost small" type="button" onClick={async () => { await prov.cloud!.signOut(); location.reload(); }}>Sign out</button>
          </div>
        )}
      </section>
    </div>
  );
}

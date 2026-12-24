import { useEffect, useState } from 'react';
import { GateRailView, Markdown } from './CardPreview';
import { getProviders } from '../lib/providers/index';
import type { SupabaseProvider } from '../lib/providers/supabase';
import { validateCard } from '../lib/validate';
import type { Card } from '../lib/types';
import { toast } from '../lib/ui';

type Item = { id: string; card: Card; ownerHandle: string; submittedAt: string };

/** Moderation queue: visible to gc_admins only (RLS enforces it server-side too). */
export default function Moderation() {
  const [cloud, setCloud] = useState<SupabaseProvider | null>(null);
  const [queue, setQueue] = useState<Item[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');

  const load = async (c: SupabaseProvider) => { try { setQueue(await c.moderationQueue()); } catch (e) { setMsg((e as Error).message); setQueue([]); } };
  useEffect(() => {
    getProviders().then(async (p) => {
      if (!p.cloud || !p.signedIn) { setMsg('Sign in with a moderator account from the studio.'); setQueue([]); return; }
      const u = await p.cloud.user();
      if (!u?.isModerator) { setMsg('This account is not a moderator.'); setQueue([]); return; }
      setCloud(p.cloud);
      load(p.cloud);
    });
  }, []);

  if (queue === null) return <p className="muted">Loading...</p>;
  if (!cloud) return <p className="notice info">{msg}</p>;
  if (queue.length === 0) return <p className="notice ok">The queue is empty.</p>;

  return (
    <ul className="drafts">
      {queue.map((it) => {
        const v = validateCard({ ...it.card, status: 'community-accepted' }, 'strict');
        return (
          <li key={it.id} className="panel stack">
            <h2 style={{ margin: 0 }}>{it.card.title}</h2>
            <p className="small muted" style={{ margin: 0 }}>By @{it.ownerHandle}, submitted {new Date(it.submittedAt).toLocaleString()}{it.card.lineage.parent ? `. Remix of ${it.card.lineage.parent.title} v${it.card.lineage.parent.version}` : ''}.</p>
            <GateRailView card={it.card} />
            <Markdown text={it.card.principle} />
            {v.ok ? <p className="notice ok">Passes the automatic honesty checks. Now check the sources by hand.</p> : <ul className="check-list">{v.errors.map((e) => <li key={e} className="bad">{e}</li>)}</ul>}
            <details><summary>Claims and sources ({it.card.claims.length})</summary><ul className="small">{it.card.claims.map((c) => <li key={c.id}>[{c.status}] {c.text} {c.refs.map((r) => { const ref = it.card.references.find((x) => x.id === r); return ref ? <a key={r} href={ref.url} rel="noopener noreferrer nofollow" target="_blank"> {ref.title}</a> : null; })}</li>)}</ul></details>
            <label className="field"><span className="label">Note to the author</span><textarea value={notes[it.id] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [it.id]: e.target.value }))} maxLength={1000} /></label>
            <div className="btn-row">
              <button className="btn small" type="button" onClick={async () => { try { await cloud.moderate(it.id, 'approve', notes[it.id] ?? ''); toast('Approved.'); load(cloud); } catch (e) { toast((e as Error).message); } }}>Approve</button>
              <button className="btn danger small" type="button" onClick={async () => { try { await cloud.moderate(it.id, 'reject', notes[it.id] ?? ''); toast('Sent back to the author.'); load(cloud); } catch (e) { toast((e as Error).message); } }}>Send back</button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

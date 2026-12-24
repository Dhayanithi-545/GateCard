import { useEffect, useState } from 'react';
import { getProviders } from '../lib/providers/index';
import type { CommentRecord } from '../lib/providers/types';
import type { SupabaseProvider } from '../lib/providers/supabase';
import { toast } from '../lib/ui';
import { signInHref } from '../lib/auth';

/**
 * Comments, only when the Supabase backend is configured AND reachable.
 * No empty boxes, no fake counts: if the cloud is unavailable this renders nothing.
 */
export default function Comments({ itemRef }: { itemRef: string }) {
  const [cloud, setCloud] = useState<SupabaseProvider | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [list, setList] = useState<CommentRecord[] | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getProviders().then(async (p) => {
      if (!p.cloud) return;
      setCloud(p.cloud);
      setSignedIn(p.signedIn);
      try { setList(await p.cloud.listComments(itemRef)); } catch { setList(null); setCloud(null); }
    });
  }, [itemRef]);

  if (!cloud || list === null) return null;

  async function post(e: React.FormEvent) {
    e.preventDefault();
    if (!cloud) return;
    setBusy(true);
    try {
      await cloud.addComment(itemRef, body);
      setBody('');
      setList(await cloud.listComments(itemRef));
    } catch (err) {
      toast((err as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <section aria-labelledby="comments-h">
      <h3 id="comments-h">Discussion{list.length > 0 ? ` (${list.length})` : ''}</h3>
      {list.length === 0 && <p className="small muted">No comments yet.</p>}
      <ul className="live-list">
        {list.map((c) => (
          <li key={c.id}>
            <div className="meta">@{c.authorHandle}, {new Date(c.createdAt).toLocaleDateString()}</div>
            <p style={{ margin: '0.25rem 0 0', whiteSpace: 'pre-wrap' }}>{c.body}</p>
            {signedIn && <button className="btn ghost small" type="button" style={{ marginTop: 8 }} onClick={async () => { try { await cloud.report('comment', c.id, 'other', 'Reported from the card page'); toast('Reported to the moderators.'); } catch (err) { toast((err as Error).message); } }}>Report</button>}
          </li>
        ))}
      </ul>
      {signedIn ? (
        <form onSubmit={post} className="stack" style={{ marginTop: 'var(--sp-4)' }}>
          <label className="field"><span className="label">Add a comment</span>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} required minLength={2} />
          </label>
          <p className="xsmall muted">Plain text. Be specific and kind; claims about facts belong in a correction with a source.</p>
          <button className="btn small" type="submit" disabled={busy || body.trim().length < 2}>{busy ? 'Posting...' : 'Post comment'}</button>
        </form>
      ) : <p className="small"><a href={signInHref(location.pathname + '#record')} data-signin-prompt>Sign in</a> to join the discussion.</p>}
    </section>
  );
}

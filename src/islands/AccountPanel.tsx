import { useEffect, useState } from 'react';
import { getProviders, type ProviderState } from '../lib/providers/index';
import type { UserInfo } from '../lib/providers/types';
import { basePath, plainAuthError, redirectUrl, safeNext } from '../lib/auth';

type Phase = 'loading' | 'off' | 'ready' | 'sending' | 'sent' | 'signed-in' | 'error';

/**
 * Sign in with an email magic link or GitHub. Afterwards Supabase returns the
 * visitor to the page they came from (?next=..., validated same-site path).
 */
export default function AccountPanel({ compact = false }: { compact?: boolean }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [prov, setProv] = useState<ProviderState | null>(null);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [next, setNext] = useState(`${basePath()}studio/`);

  useEffect(() => {
    setNext(safeNext(new URLSearchParams(location.search).get('next') ?? (compact ? location.pathname + location.hash : null)));
    getProviders().then(async (p) => {
      setProv(p);
      if (!p.cloud) { setPhase('off'); return; }
      if (p.signedIn) {
        try { setUser(await p.cloud.user()); } catch { /* still signed in */ }
        setPhase('signed-in');
        return;
      }
      setPhase('ready');
    });
  }, [compact]);

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    if (!prov?.cloud) return;
    setErr('');
    setPhase('sending');
    try {
      await prov.cloud.signInWithEmail(email.trim(), redirectUrl(next));
      setPhase('sent');
    } catch (ex) {
      setErr(plainAuthError(ex));
      setPhase('error');
    }
  }
  async function github() {
    if (!prov?.cloud) return;
    setErr('');
    try {
      await prov.cloud.signInWithGitHub(redirectUrl(next));
    } catch (ex) {
      setErr(plainAuthError(ex));
      setPhase('error');
    }
  }

  if (phase === 'loading') return <p className="muted" aria-busy="true">Checking your account...</p>;

  if (phase === 'off') {
    const why = prov?.cloudStatus === 'schema-missing' ? 'Accounts are being set up on this site and are not ready yet.'
      : prov?.cloudStatus === 'unreachable' ? 'The account service is not answering right now.'
      : 'Accounts are not switched on for this site.';
    return (
      <div className="notice info" data-account-off>
        <p style={{ margin: 0 }}><strong>{why}</strong> You do not need one: drafts, remixes and collections are saved in this browser, and you can propose a card through GitHub or export it as a file.</p>
        <p style={{ margin: 'var(--sp-2) 0 0' }}><a href={`${basePath()}studio/`}>Go to your studio</a></p>
      </div>
    );
  }

  if (phase === 'signed-in') {
    return (
      <div className="stack" data-account-signed-in>
        <p className="notice ok" style={{ margin: 0 }}>Signed in as <strong>{user?.handle ? `@${user.handle}` : user?.email ?? 'your account'}</strong>{user?.email && user?.handle ? ` (${user.email})` : ''}.</p>
        <div className="btn-row">
          <a className="btn" href={next}>Continue</a>
          <a className="btn ghost" href={`${basePath()}studio/`}>My studio</a>
          {user?.isModerator && <a className="btn ghost" href={`${basePath()}moderation/`}>Moderation</a>}
          <button className="btn ghost" type="button" onClick={async () => { await prov?.cloud?.signOut(); location.reload(); }}>Sign out</button>
        </div>
      </div>
    );
  }

  if (phase === 'sent') {
    return (
      <div className="notice ok" role="status" data-account-sent>
        <p style={{ margin: 0 }}><strong>Check your email.</strong> We sent a sign-in link to {email}. Open it on this device and you will come back to where you were.</p>
        <p style={{ margin: 'var(--sp-2) 0 0' }}><button className="btn ghost small" type="button" onClick={() => setPhase('ready')}>Use a different email</button></p>
      </div>
    );
  }

  return (
    <div className="account-panel stack" data-account-form>
      <form className="stack" onSubmit={sendLink} noValidate={false}>
        <label className="field">
          <span className="label">Email address</span>
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.org" aria-invalid={phase === 'error' ? true : undefined} aria-describedby="account-hint" />
          <span className="hint" id="account-hint">We email you a one-time link. No password.</span>
        </label>
        <button className={`btn${phase === 'sending' ? ' is-busy' : ''}`} type="submit" disabled={phase === 'sending' || !email.includes('@')}>{phase === 'sending' ? 'Sending the link...' : 'Email me a sign-in link'}</button>
      </form>
      <div className="or" aria-hidden="true"><span>or</span></div>
      <button className="btn ghost" type="button" onClick={github} data-github>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.7.3 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5z" /></svg>
        Continue with GitHub
      </button>
      {phase === 'error' && err && <p className="notice danger" role="alert" style={{ margin: 0 }}>{err}</p>}
      <p className="xsmall muted" style={{ margin: 0 }}>An account lets you propose cards to the moderators, comment and follow. Everything else works without one.</p>
    </div>
  );
}

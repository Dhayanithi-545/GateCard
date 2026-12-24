import { useEffect, useRef, useState } from 'react';
import { getProviders, type ProviderState } from '../lib/providers/index';
import type { UserInfo } from '../lib/providers/types';
import { basePath, signInHref } from '../lib/auth';

/**
 * Header account control on every page. Server-rendered as a plain
 * "Sign in" link (works without JavaScript); once hydrated, a signed-in
 * visitor sees their handle with a menu.
 */
export default function AccountMenu({ base }: { base: string }) {
  const [href, setHref] = useState(`${base}account/`);
  const [state, setState] = useState<ProviderState | null>(null);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    setHref(signInHref());
    getProviders().then(async (p) => {
      setState(p);
      if (p.cloud && p.signedIn) {
        try { setUser(await p.cloud.user()); } catch { setUser(null); }
      }
    });
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) { if (e.key === 'Escape') setOpen(false); return; }
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  if (!state?.signedIn || !user) {
    return <a className="nav-signin" href={href} data-signin>Sign in</a>;
  }
  const name = user.handle ? `@${user.handle}` : user.email ?? 'Account';
  const initial = (user.handle ?? user.email ?? '?').slice(0, 1).toUpperCase();
  const b = basePath();
  return (
    <span className="rel account-menu" ref={wrap}>
      <button type="button" className="account-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-account>
        <span className="avatar" aria-hidden="true">{initial}</span>
        <span className="account-name">{name}</span>
      </button>
      {open && (
        <div className="popover account-pop" role="menu">
          <a role="menuitem" href={`${b}studio/`}>My studio</a>
          <a role="menuitem" href={`${b}studio/#collections`}>My collections</a>
          <a role="menuitem" href={`${b}account/`}>Account</a>
          {user.isModerator && <a role="menuitem" href={`${b}moderation/`}>Moderation</a>}
          <button role="menuitem" type="button" onClick={async () => { await state.cloud?.signOut(); location.reload(); }}>Sign out</button>
        </div>
      )}
    </span>
  );
}

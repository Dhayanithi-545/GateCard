import { useEffect, useRef, useState } from 'react';
import { local } from '../lib/providers/index';
import { now, uid } from '../lib/providers/local';
import type { Collection, ItemRef } from '../lib/providers/types';
import { flyToTray, toast } from '../lib/ui';

interface Props { itemRef: ItemRef; title: string; compact?: boolean }

/** Collect a card into one of your collections (stored in this browser, exportable). */
export default function CollectButton({ itemRef, title, compact = false }: Props) {
  const [cols, setCols] = useState<Collection[] | null>(null);
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  const load = () => local.listCollections().then(setCols).catch(() => setCols([]));
  useEffect(() => {
    load();
    const on = () => load();
    window.addEventListener('gatecard:changed', on);
    return () => window.removeEventListener('gatecard:changed', on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } return; }
      if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    pop.current?.querySelector<HTMLElement>('input')?.focus();
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const inAny = !!cols?.some((c) => c.items.some((i) => i.ref === itemRef));

  async function toggleIn(c: Collection) {
    const has = c.items.some((i) => i.ref === itemRef);
    const items = has ? c.items.filter((i) => i.ref !== itemRef) : [...c.items, { ref: itemRef, title, addedAt: now() }];
    await local.saveCollection({ ...c, items });
    if (!has && btn.current) flyToTray(btn.current);
    toast(has ? `Removed from "${c.title}".` : `Collected into "${c.title}".`);
  }

  async function quickCollect() {
    if (!cols) return;
    if (cols.length === 0) {
      const c: Collection = { id: uid('col-'), title: 'My cabinet', description: 'Cards I collected while visiting.', items: [], created: now(), updated: now() };
      await toggleIn(c);
      return;
    }
    if (cols.length === 1) { await toggleIn(cols[0]); return; }
    setOpen((o) => !o);
  }

  async function create() {
    const name = newName.trim().slice(0, 80);
    if (!name) return;
    const c: Collection = { id: uid('col-'), title: name, description: '', items: [], created: now(), updated: now() };
    setNewName('');
    await toggleIn(c);
  }

  return (
    <span className="rel">
      <button
        ref={btn}
        type="button"
        className={`btn${inAny ? '' : ' ghost'}${compact ? ' small' : ''}`}
        aria-pressed={inAny}
        aria-haspopup={cols && cols.length > 1 ? 'dialog' : undefined}
        aria-expanded={cols && cols.length > 1 ? open : undefined}
        onClick={quickCollect}
        disabled={!cols}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" fill={inAny ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
        {inAny ? 'Collected' : 'Collect'}
      </button>
      {open && cols && (
        <div className="popover" ref={pop} role="dialog" aria-label="Choose collections">
          {cols.map((c) => (
            <label key={c.id}>
              <input type="checkbox" checked={c.items.some((i) => i.ref === itemRef)} onChange={() => toggleIn(c)} />
              {c.title} <span className="xsmall muted">({c.items.length})</span>
            </label>
          ))}
          <form onSubmit={(e) => { e.preventDefault(); create(); }} className="btn-row">
            <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New collection" aria-label="New collection name" maxLength={80} style={{ flex: 1 }} />
            <button className="btn small" type="submit" disabled={!newName.trim()}>Add</button>
          </form>
        </div>
      )}
    </span>
  );
}

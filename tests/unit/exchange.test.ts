import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeFragment, encodeFragment, makeBundle, parseBundle, MAX_IMPORT_BYTES } from '../../src/lib/exchange';
import { blankCard, bumpVersion, createRemix } from '../../src/lib/remix';
import { validateCard } from '../../src/lib/validate';
import type { Card } from '../../src/lib/types';
import type { Collection, DraftRecord } from '../../src/lib/providers/types';

const parent = JSON.parse(readFileSync('src/content/inventions/fog-shelter.json', 'utf8')) as Card;

function sample() {
  const remix = bumpVersion(createRemix(parent, { name: 'Asha', handle: 'asha' }), 'Added a planter-first mode');
  const fresh = { ...blankCard({ name: 'Asha', handle: 'asha' }), title: 'My own idea' };
  const drafts: DraftRecord[] = [
    { card: remix, state: 'draft', updatedAt: '2026-12-24T10:00:00.000Z' },
    { card: fresh, state: 'proposed', updatedAt: '2026-12-24T11:00:00.000Z' },
  ];
  const col: Collection = {
    id: 'col-abc', title: 'Water ideas', description: 'For class', created: '2026-12-24', updated: '2026-12-24',
    items: [{ ref: 'editorial:fog-shelter', title: parent.title, addedAt: '2026-12-24' }, { ref: `draft:${remix.id}`, title: remix.title, addedAt: '2026-12-24' }],
  };
  return { remix, fresh, drafts, col };
}

describe('remix', () => {
  it('locks attribution and lineage to the parent', () => {
    const r = createRemix(parent, { name: 'Asha', handle: 'asha' });
    expect(r.id).not.toBe(parent.id);
    expect(r.status).toBe('draft');
    expect(r.lineage.parent).toEqual({ id: 'fog-shelter', version: parent.version, title: parent.title, authors: ['GateCard editorial desk'] });
    expect(r.versions[0].summary).toMatch(/Remixed from "The Fog Shelter" version 1/);
    expect(r.claims).toEqual(parent.claims);
    expect(validateCard(r, 'draft').ok).toBe(true);
  });
  it('a blank draft is structurally valid and fully unassessed', () => {
    const b = blankCard();
    expect(validateCard(b, 'draft').ok).toBe(true);
    expect(b.derivedClass).toBe('speculative');
  });
});

describe('export / import round trip', () => {
  it('restores drafts, collections and lineage exactly', () => {
    const { drafts, col, remix } = sample();
    const text = JSON.stringify(makeBundle(drafts, [col], [{ ref: 'creator:gatecard-editorial', title: 'Editorial desk', kind: 'creator', addedAt: '2026-12-24' }]));
    const r = parseBundle(text);
    expect(r.errors).toEqual([]);
    expect(r.drafts).toHaveLength(2);
    const back = r.drafts.find((d) => d.card.id === remix.id)!;
    expect(back.card.lineage).toEqual(remix.lineage);
    expect(back.card.versions).toEqual(remix.versions);
    expect(back.card.version).toBe(2);
    expect(back.card).toEqual({ ...remix, status: 'draft' });
    expect(r.drafts[1].state).toBe('proposed');
    expect(r.collections).toEqual([col]);
    expect(r.watch).toHaveLength(1);
  });

  it('accepts a single bare card file', () => {
    const r = parseBundle(JSON.stringify(sample().remix));
    expect(r.drafts).toHaveLength(1);
  });

  it('reports bad input instead of throwing', () => {
    expect(parseBundle('').errors[0]).toMatch(/empty/);
    expect(parseBundle('{not json').errors[0]).toMatch(/not valid JSON/);
    expect(parseBundle('{"format":"other"}').errors[0]).toMatch(/not a GateCard file/);
    expect(parseBundle(JSON.stringify({ format: 'gatecard-bundle', formatVersion: 99 })).errors[0]).toMatch(/newer version/);
    expect(parseBundle('x'.repeat(MAX_IMPORT_BYTES + 1)).errors[0]).toMatch(/larger than/);
  });

  it('drops invalid drafts, bad refs, prototype keys, scripts-as-images and control characters', () => {
    const { remix } = sample();
    const evil = { ...remix, id: 'evil-card', title: 'Evil‮ <script>alert(1)</script>', __proto__: { polluted: true } } as unknown as Card;
    const broken = { ...remix, id: 'BAD ID!' };
    const bundle = {
      format: 'gatecard-bundle', formatVersion: 1, exportedAt: 'x',
      drafts: [{ card: evil, state: 'hacked' }, { card: broken }],
      collections: [{ id: 'c1', title: 'ok', items: [{ ref: 'javascript:alert(1)', title: 'x' }, { ref: 'editorial:fog-shelter', title: 'Fog' }] }],
      watch: [{ ref: 'x', kind: 'nope' }],
      images: [{ id: 'img-a1', dataUrl: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+' }, { id: 'img-b2', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }],
    };
    const raw = JSON.stringify(bundle).replace('"drafts":[{"card":{', '"drafts":[{"card":{"__proto__":{"polluted":true},');
    const r = parseBundle(raw);
    expect(r.drafts).toHaveLength(1);
    expect(r.drafts[0].state).toBe('draft');
    expect(r.drafts[0].card.title).toBe('Evil <script>alert(1)</script>'); // kept as inert text, rendered via textContent
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(r.drafts[0].card, '__proto__')).toBe(false);
    expect(r.collections[0].items.map((i) => i.ref)).toEqual(['editorial:fog-shelter']);
    expect(r.watch).toHaveLength(0);
    expect(r.images.map((i) => i.id)).toEqual(['img-b2']);
    expect(r.errors.join(' ')).toMatch(/rejected/);
  });

  it('share links round-trip through the URL fragment', async () => {
    const { remix } = sample();
    const frag = await encodeFragment(remix);
    expect(frag).toBeTruthy();
    expect(frag!.length).toBeLessThan(6000);
    const back = await decodeFragment(frag!);
    expect(back?.lineage).toEqual(remix.lineage);
    expect(back?.title).toBe(remix.title);
    expect(await decodeFragment('z.not-base64!!')).toBeNull();
    expect(await decodeFragment('q.abc')).toBeNull();
  });
});

import MiniSearch from 'minisearch';
import { GATE_KEYS, type Card } from './types';

export interface SearchDoc {
  id: string;
  title: string;
  tagline: string;
  tags: string;
  rooms: string[];
  cls: string;
  gates: Record<string, string>;
  text: string;
  kind: 'editorial' | 'draft' | 'community';
}

export function toSearchDoc(c: Card, kind: SearchDoc['kind'] = 'editorial'): SearchDoc {
  return {
    id: kind === 'editorial' ? c.id : `${kind}:${c.id}`,
    title: c.title,
    tagline: c.tagline,
    tags: c.tags.join(' '),
    rooms: c.collections,
    cls: c.derivedClass,
    gates: Object.fromEntries(GATE_KEYS.map((k) => [k, c.gates[k].state])),
    text: [c.problem, c.principle, c.components.map((x) => `${x.name} ${x.material}`).join(' '), c.users.join(' ')].join(' ').slice(0, 4000),
    kind,
  };
}

export function buildSearchDocs(cards: Card[]): SearchDoc[] {
  return cards.map((c) => toSearchDoc(c));
}

/** Typo tolerant (fuzzy 0.2 = about one edit per five letters), prefix matching, title boosted. */
export function makeIndex(docs: SearchDoc[]) {
  const ms = new MiniSearch<SearchDoc>({
    fields: ['title', 'tagline', 'tags', 'text'],
    storeFields: ['id', 'title', 'kind'],
    searchOptions: { boost: { title: 3, tags: 2, tagline: 1.5 }, fuzzy: 0.2, prefix: true, combineWith: 'AND' },
  });
  ms.addAll(docs);
  return ms;
}

export function search(ms: MiniSearch<SearchDoc>, q: string): string[] {
  const query = q.trim();
  if (!query) return [];
  let res = ms.search(query);
  if (res.length === 0) res = ms.search(query, { combineWith: 'OR' });
  return res.map((r) => String(r.id));
}

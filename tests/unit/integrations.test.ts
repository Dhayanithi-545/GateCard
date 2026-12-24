import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildIssueUrl } from '../../src/lib/submit';
import { parseOpenAlex, parseWikiSummary } from '../../src/lib/live';
import { createRemix } from '../../src/lib/remix';
import { makeIndex, search, buildSearchDocs } from '../../src/lib/search';
import { readdirSync } from 'node:fs';
import type { Card } from '../../src/lib/types';

const cards = readdirSync('src/content/inventions').map((f) => JSON.parse(readFileSync(`src/content/inventions/${f}`, 'utf8')) as Card);
const fog = cards.find((c) => c.id === 'fog-shelter')!;

describe('GitHub issue-form submission URL', () => {
  it('prefills the submit form', () => {
    const u = new URL(buildIssueUrl(fog, 'Dhayanithi-545/GateCard', true)!);
    expect(u.origin + u.pathname).toBe('https://github.com/Dhayanithi-545/GateCard/issues/new');
    expect(u.searchParams.get('template')).toBe('submit-invention.yml');
    expect(u.searchParams.get('invention-title')).toBe('The Fog Shelter');
    expect(u.searchParams.get('gates')).toMatch(/Derived class: Engineering extrapolation/);
    expect(u.toString().length).toBeLessThan(8192);
  });
  it('uses the remix form with lineage for remixes', () => {
    const u = new URL(buildIssueUrl(createRemix(fog), 'a/b', true)!);
    expect(u.searchParams.get('template')).toBe('remix.yml');
    expect(u.searchParams.get('remix-of')).toMatch(/The Fog Shelter \(fog-shelter, version 1\)/);
  });
  it('is absent when no submission repo is configured', () => {
    expect(buildIssueUrl(fog, '', false)).toBeNull();
  });
});

describe('typo-tolerant search', () => {
  const ms = makeIndex(buildSearchDocs(cards));
  it('finds cards by exact words', () => {
    expect(search(ms, 'fog')[0]).toBe('fog-shelter');
    expect(search(ms, 'perpetual')).toContain('overbalanced-wheel');
  });
  it('tolerates a one-letter typo', () => {
    expect(search(ms, 'sheltar')).toContain('fog-shelter');
    expect(search(ms, 'nanotub')).toContain('space-elevator');
    expect(search(ms, 'teleportaton')).toContain('transporter-booth');
  });
  it('indexes 500 synthetic cards and answers in well under 50 ms', () => {
    const docs = Array.from({ length: 500 }, (_, i) => ({ ...buildSearchDocs([cards[i % cards.length]])[0], id: `s-${i}` }));
    const big = makeIndex(docs);
    const t = performance.now();
    search(big, 'radiative coolng roof');
    expect(performance.now() - t).toBeLessThan(50);
  });
});

describe('live research parsers (external data is untrusted)', () => {
  it('keeps only https works with titles', () => {
    const r = parseOpenAlex({ results: [
      { id: 'https://openalex.org/W1', display_name: 'Fog nets', publication_year: 2013, doi: 'https://doi.org/10.1/x', primary_location: { source: { display_name: 'Langmuir' } } },
      { id: 'javascript:alert(1)', display_name: 'Bad' },
      { id: 'https://openalex.org/W2', display_name: '' },
      { id: 'https://openalex.org/W3', display_name: 'No DOI', doi: 'javascript:x' },
    ] }, 'fog');
    expect(r.map((w) => w.url)).toEqual(['https://doi.org/10.1/x', 'https://openalex.org/W3']);
    expect(r[0].venue).toBe('Langmuir');
    expect(parseOpenAlex(null, 'x')).toEqual([]);
  });
  it('accepts only en.wikipedia.org pages and skips disambiguation', () => {
    expect(parseWikiSummary({ title: 'Fog collection', extract: 'Fog collection is...', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Fog_collection' } } })?.title).toBe('Fog collection');
    expect(parseWikiSummary({ title: 'X', extract: 'y', content_urls: { desktop: { page: 'https://evil.example/wiki' } } })).toBeNull();
    expect(parseWikiSummary({ type: 'disambiguation', title: 'X', extract: 'y', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/X' } } })).toBeNull();
  });
});

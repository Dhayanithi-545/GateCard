import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cardIssues, inventionSchema } from '../../src/lib/schema';
import { validateCard } from '../../src/lib/validate';

const load = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const fixture = (n: string) => load(join('tests/fixtures', n));

describe('build-time schema (honesty enforced by the build)', () => {
  it('accepts every editorial card in the repository', () => {
    const dir = 'src/content/inventions';
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const f of files) {
      const card = load(join(dir, f));
      expect({ file: f, issues: cardIssues(card) }).toEqual({ file: f, issues: [] });
      expect(card.id).toBe(f.replace(/\.json$/, ''));
      expect(inventionSchema.safeParse(card).success).toBe(true);
    }
  });

  it('accepts the good fixture', () => {
    expect(inventionSchema.safeParse(fixture('good-card.json')).success).toBe(true);
  });

  it('fails a card with a "referenced" claim that cites nothing', () => {
    const r = inventionSchema.safeParse(fixture('bad-unreferenced-claim.json'));
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toMatch(/marked referenced but cites no reference/);
  });

  it('fails a card whose gate cites a missing claim', () => {
    const r = inventionSchema.safeParse(fixture('bad-gate-missing-claim.json'));
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toMatch(/gate \\"physics\\" cites missing claim \\"no-such-claim\\"/);
  });

  it('fails a card whose derived class was hand-set against the rule', () => {
    const r = inventionSchema.safeParse(fixture('bad-derived-class.json'));
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toMatch(/derivedClass is \\"established-science\\" but the gate rule gives \\"engineering-extrapolation\\"/);
  });

  it('fails a claim that is neither referenced nor an unverified hypothesis', () => {
    const r = inventionSchema.safeParse(fixture('bad-claim-status.json'));
    expect(r.success).toBe(false);
  });

  it('rejects editorial demos credited to an invented person', () => {
    const c = fixture('good-card.json');
    c.authors = [{ name: 'Dr. Jane Inventor', handle: 'jane' }];
    expect(validateCard(c, 'strict').errors.join()).toMatch(/editorial demo cards must be credited/);
  });

  it('validates art direction colours and layouts', () => {
    const c = fixture('good-card.json');
    c.art = { palette: { bg: 'red', ink: '#000', accent: '#fff' }, layout: 'collage' };
    const errs = validateCard(c, 'strict').errors.join('\n');
    expect(errs).toMatch(/art.palette.bg must be a hex colour/);
    expect(errs).toMatch(/art.layout must be one of/);
  });

  it('in draft mode, honesty gaps are warnings, structure errors are still errors', () => {
    const c = fixture('bad-unreferenced-claim.json');
    c.status = 'draft';
    const r = validateCard(c, 'draft');
    expect(r.ok).toBe(true);
    expect(r.warnings.join()).toMatch(/cites no reference/);
    c.gates.physics.claimIds = ['ghost'];
    expect(validateCard(c, 'draft').ok).toBe(false);
  });
});

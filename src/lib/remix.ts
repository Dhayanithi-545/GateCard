import { deriveClass } from './derive';
import { GATE_KEYS, type Author, type Card, type Gates } from './types';

const today = () => new Date().toISOString().slice(0, 10);
const rand = () => Math.random().toString(36).slice(2, 7);

export function slugify(s: string, max = 48): string {
  const out = s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max);
  return out || 'untitled';
}

export const YOU: Author = { name: 'You (unnamed)', handle: 'you' };

function emptyGates(): Gates {
  return Object.fromEntries(GATE_KEYS.map((k) => [k, { state: 'unassessed', reason: '', claimIds: [] }])) as unknown as Gates;
}

/** A fresh, empty draft. Every gate starts Unassessed: nothing is claimed yet. */
export function blankCard(author: Author = YOU): Card {
  const gates = emptyGates();
  return {
    schemaVersion: 1,
    id: `draft-${rand()}${Date.now().toString(36).slice(-3)}`,
    title: '',
    tagline: '',
    status: 'draft',
    authors: [author],
    license: 'CC-BY-SA-4.0',
    collections: [],
    tags: [],
    problem: '',
    users: [],
    principle: '',
    components: [],
    steps: [],
    diagrams: [],
    claims: [],
    references: [],
    gates,
    derivedClass: deriveClass(gates),
    complexity: 'medium',
    limitations: [],
    trl: [],
    relatives: [],
    smallestExperiment: '',
    concepts: [],
    wikipedia: [],
    lineage: {},
    version: 1,
    versions: [{ version: 1, date: today(), summary: 'Started a new draft.' }],
    created: today(),
    updated: today(),
  };
}

/**
 * Remix: a copy of the parent with locked attribution. The lineage records the
 * parent's id, version, title and authors; the evidence ledger is kept so the
 * remixer starts from the same claims and can change them openly.
 */
export function createRemix(parent: Card, author: Author = YOU): Card {
  const copy: Card = JSON.parse(JSON.stringify(parent));
  const id = `${slugify(parent.id, 40)}-remix-${rand()}`;
  return {
    ...copy,
    id,
    title: `${parent.title} (remix)`,
    status: 'draft',
    authors: [author],
    lineage: { parent: { id: parent.id, version: parent.version, title: parent.title, authors: parent.authors.map((a) => a.name) } },
    version: 1,
    versions: [{ version: 1, date: today(), summary: `Remixed from "${parent.title}" version ${parent.version}.` }],
    created: today(),
    updated: today(),
    derivedClass: deriveClass(copy.gates),
  };
}

/** Record a new version of a draft (called when the author saves a milestone). */
export function bumpVersion(card: Card, summary: string): Card {
  const v = card.version + 1;
  return { ...card, version: v, versions: [...card.versions, { version: v, date: today(), summary: summary.slice(0, 300) || 'Edited.' }], updated: today() };
}

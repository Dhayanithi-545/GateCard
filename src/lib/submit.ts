import { SUBMIT_ENABLED, SUBMIT_REPO } from './config';
import { CLASS_LABELS, GATE_KEYS, GATE_LABELS, STATE_LABELS, type Card } from './types';
import { deriveClass } from './derive';

const cap = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Prefilled GitHub Issue Form URL ("Propose on GitHub"). Field ids match
 * .github/ISSUE_TEMPLATE/submit-invention.yml. The submitter needs their own
 * GitHub account; nothing is published until a curator accepts it.
 */
export function buildIssueUrl(card: Card, repo = SUBMIT_REPO, enabled = SUBMIT_ENABLED): string | null {
  if (!enabled || !repo) return null;
  const isRemix = !!card.lineage.parent;
  const gates = GATE_KEYS.map((k) => `- ${GATE_LABELS[k]}: ${STATE_LABELS[card.gates[k].state]}. ${card.gates[k].reason}`).join('\n');
  const claims = card.claims
    .map((c) => `- [${c.id}] ${c.text} (${c.status === 'referenced' ? `refs: ${c.refs.join(', ')}` : `unverified hypothesis, ${c.confidence} confidence`})`)
    .join('\n');
  const refs = card.references.map((r) => `- [${r.id}] ${r.title}, ${r.publisher}${r.year ? ` (${r.year})` : ''}: ${r.url}`).join('\n');
  const params = new URLSearchParams({
    template: isRemix ? 'remix.yml' : 'submit-invention.yml',
    title: cap(`${isRemix ? '[Remix]' : '[Invention]'} ${card.title}`, 120),
    'invention-title': cap(card.title, 120),
    tagline: cap(card.tagline, 160),
    problem: cap(card.problem, 1500),
    principle: cap(card.principle, 1500),
    category: card.collections[0] ?? '',
    tags: card.tags.join(', '),
    gates: cap(`${gates}\n\nDerived class: ${CLASS_LABELS[deriveClass(card.gates)]}`, 1500),
    claims: cap(claims, 2000),
    references: cap(refs, 1500),
  });
  if (isRemix) params.set('remix-of', `${card.lineage.parent!.title} (${card.lineage.parent!.id}, version ${card.lineage.parent!.version})`);
  return `https://github.com/${repo}/issues/new?${params.toString()}`;
}

// Core GateCard data model. Shared by the build (content schema), the
// studio (drafts, remixes), import/export and the Supabase provider.

export const GATE_KEYS = ['physics', 'materials', 'energy', 'safety', 'cost', 'ethics'] as const;
export type GateKey = (typeof GATE_KEYS)[number];

export const GATE_STATES = ['open', 'ajar', 'closed', 'unassessed'] as const;
export type GateState = (typeof GATE_STATES)[number];

export const FEASIBILITY_CLASSES = [
  'established-science',
  'engineering-extrapolation',
  'speculative',
  'violates-known-constraints',
] as const;
export type FeasibilityClass = (typeof FEASIBILITY_CLASSES)[number];

export const CARD_STATUSES = ['editorial-demo', 'community-accepted', 'draft'] as const;
export type CardStatus = (typeof CARD_STATUSES)[number];

export const CONFIDENCES = ['low', 'medium', 'high'] as const;
export type Confidence = (typeof CONFIDENCES)[number];

export const CLAIM_STATUSES = ['referenced', 'unverified-hypothesis'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const COMPLEXITIES = ['low', 'medium', 'high', 'extreme'] as const;
export type Complexity = (typeof COMPLEXITIES)[number];

export const DIAGRAM_KINDS = ['labelled', 'exploded', 'steps'] as const;
export type DiagramKind = (typeof DIAGRAM_KINDS)[number];

export interface Author {
  name: string;
  /** Stable handle used for per-creator feeds. Lowercase, a-z0-9 and dashes. */
  handle: string;
  url?: string;
}

export interface Reference {
  id: string;
  title: string;
  publisher: string;
  year?: number;
  url: string;
  /** ISO date the reference was checked by a curator. */
  accessed: string;
  note?: string;
}

export interface Claim {
  id: string;
  text: string;
  status: ClaimStatus;
  confidence: Confidence;
  refs: string[];
}

export interface Gate {
  state: GateState;
  reason: string;
  claimIds: string[];
}

export type Gates = Record<GateKey, Gate>;

export interface Component {
  name: string;
  material: string;
  role: string;
}

export interface Step {
  title: string;
  text: string;
}

export interface Diagram {
  id: string;
  kind: DiagramKind;
  title: string;
  caption: string;
  /** Full text equivalent of the diagram for screen readers and no-image contexts. */
  alt: string;
  /** Editorial: file name of a reviewed SVG in src/diagrams/<card id>/. */
  src?: string;
  /** Local drafts: id of an image blob stored in IndexedDB (re-encoded PNG/JPEG/WebP). */
  imageId?: string;
  /** Cloud drafts: public URL in the Supabase storage bucket. */
  imageUrl?: string;
}

export interface TrlEntry {
  component: string;
  level: number;
  note: string;
  claimIds: string[];
}

export interface EnergyInput {
  key: string;
  label: string;
  unit: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  /** Claim that backs this value, or omitted when it is a stated assumption. */
  claimId?: string;
  assumption?: string;
}

export interface EnergyOutput {
  key: string;
  label: string;
  unit: string;
  /** Safe arithmetic expression over input/output keys: + - * / ^ ( ) and numbers. */
  expr: string;
  digits?: number;
}

export interface EnergyBudget {
  title: string;
  question: string;
  inputs: EnergyInput[];
  outputs: EnergyOutput[];
  conclusion: string;
}

export interface Relative {
  title: string;
  url?: string;
  note: string;
  kind: 'prototype' | 'product' | 'paper' | 'history' | 'project';
}

export interface Version {
  version: number;
  date: string;
  summary: string;
}

export interface Lineage {
  parent?: { id: string; version: number; title: string; authors: string[] };
}

export const ART_LAYOUTS = ['blueprint', 'specimen', 'poster', 'comic', 'timeline', 'exploded'] as const;
export type ArtLayout = (typeof ART_LAYOUTS)[number];

/** Optional per-invention art direction. Colours are #rgb or #rrggbb hex. */
export interface Art {
  palette: { bg: string; ink: string; accent: string; accent2?: string };
  /** Background pattern SVG file name in src/diagrams/<card id>/. */
  pattern?: string;
  /** Playful hero illustration SVG file name in src/diagrams/<card id>/. */
  hero?: string;
  /** One word, e.g. "fog" or "gears". */
  motif?: string;
  layout: ArtLayout;
}

export interface Card {
  schemaVersion: 1;
  id: string;
  title: string;
  tagline: string;
  status: CardStatus;
  authors: Author[];
  license: 'CC-BY-SA-4.0';
  collections: string[];
  tags: string[];
  problem: string;
  users: string[];
  principle: string;
  components: Component[];
  steps: Step[];
  diagrams: Diagram[];
  claims: Claim[];
  references: Reference[];
  gates: Gates;
  derivedClass: FeasibilityClass;
  complexity: Complexity;
  limitations: string[];
  trl: TrlEntry[];
  energyBudget?: EnergyBudget;
  art?: Art;
  relatives: Relative[];
  smallestExperiment: string;
  /** Search terms for the live OpenAlex panel. */
  concepts: string[];
  /** Wikipedia article titles for the live summary panel. */
  wikipedia: string[];
  lineage: Lineage;
  version: number;
  versions: Version[];
  created: string;
  updated: string;
}

export const GATE_LABELS: Record<GateKey, string> = {
  physics: 'Physics',
  materials: 'Materials',
  energy: 'Energy',
  safety: 'Safety',
  cost: 'Cost & manufacturability',
  ethics: 'Ethics & society',
};

export const GATE_QUESTIONS: Record<GateKey, string> = {
  physics: 'Does it break a known law of nature?',
  materials: 'Do the materials it needs exist, at the scale it needs?',
  energy: 'Is there enough energy, delivered where and when it is needed?',
  safety: 'Can it be made safe for users and bystanders?',
  cost: 'Could it be built and maintained at a sane cost?',
  ethics: 'Who could be harmed, excluded or surveilled?',
};

export const STATE_LABELS: Record<GateState, string> = {
  open: 'Open',
  ajar: 'Ajar',
  closed: 'Closed',
  unassessed: 'Unassessed',
};

export const STATE_MEANINGS: Record<GateState, string> = {
  open: 'Known science and engineering already allow this.',
  ajar: 'Not ruled out, but unproven at the scale or cost required.',
  closed: 'Blocked by known constraints as far as current evidence shows.',
  unassessed: 'Nobody has made the case either way yet.',
};

export const CLASS_LABELS: Record<FeasibilityClass, string> = {
  'established-science': 'Established science',
  'engineering-extrapolation': 'Engineering extrapolation',
  speculative: 'Speculative',
  'violates-known-constraints': 'Violates known constraints',
};

export const CLASS_MEANINGS: Record<FeasibilityClass, string> = {
  'established-science': 'Every gate is open. Nothing here goes beyond known science; it simply has not been built this way.',
  'engineering-extrapolation': 'No gate is closed, but at least one is only ajar: the science holds, the engineering is unproven.',
  speculative: 'A non-physics gate is closed, or a gate is unassessed. It may be possible one day, on evidence nobody has yet.',
  'violates-known-constraints': 'The physics gate is closed. As described, it conflicts with well-established physical law.',
};

export const COMPLEXITY_LABELS: Record<Complexity, string> = {
  low: 'Low: a workshop could try it',
  medium: 'Medium: a small lab or skilled maker team',
  high: 'High: an industrial programme',
  extreme: 'Extreme: civilisation-scale engineering',
};

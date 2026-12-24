import { deriveClass } from './derive';
import { identifiers, FormulaError } from './energy';
import {
  ART_LAYOUTS, CARD_STATUSES, CLAIM_STATUSES, COMPLEXITIES, CONFIDENCES, DIAGRAM_KINDS, FEASIBILITY_CLASSES,
  GATE_KEYS, GATE_STATES, type Card,
} from './types';

/**
 * One validator, three callers:
 *  - the Astro content schema (strict): a bad editorial card FAILS THE BUILD;
 *  - the studio and import (draft): structure is enforced, honesty rules are
 *    reported as warnings until the author proposes the card;
 *  - the Supabase provider before submit (strict).
 * Hand-written instead of a schema library so the same code ships to the
 * browser without extra weight.
 */
export type Mode = 'strict' | 'draft';

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const LIMITS = { short: 160, medium: 600, long: 6000 };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

export function isSafeHttpUrl(u: unknown): boolean {
  if (!isStr(u) || u.length > 2000) return false;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateCard(input: unknown, mode: Mode = 'strict'): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  // Honesty problems are errors in strict mode and warnings in draft mode.
  const honesty = (msg: string) => (mode === 'strict' ? errors : warnings).push(msg);

  if (!isObj(input)) return { ok: false, errors: ['Card must be a JSON object'], warnings };
  const c = input as Partial<Card> & Record<string, unknown>;

  const str = (field: string, max: number, required = true) => {
    const v = c[field];
    if (v === undefined || v === '') {
      if (required) (mode === 'strict' ? errors : warnings).push(`${field} is required`);
      return;
    }
    if (!isStr(v)) errors.push(`${field} must be text`);
    else if (v.length > max) errors.push(`${field} is longer than ${max} characters`);
  };

  if (c.schemaVersion !== 1) errors.push('schemaVersion must be 1');
  if (!isStr(c.id) || !ID.test(c.id)) errors.push('id must be lowercase letters, digits and dashes (max 80)');
  str('title', 120);
  str('tagline', LIMITS.short);
  str('problem', LIMITS.long);
  str('principle', LIMITS.long);
  str('smallestExperiment', LIMITS.medium, mode === 'strict');
  if (!CARD_STATUSES.includes(c.status as never)) errors.push(`status must be one of ${CARD_STATUSES.join(', ')}`);
  if (mode === 'strict' && c.status === 'draft') errors.push('a published card cannot have status "draft"');
  if (c.license !== 'CC-BY-SA-4.0') errors.push('license must be CC-BY-SA-4.0');
  if (!COMPLEXITIES.includes(c.complexity as never)) errors.push(`complexity must be one of ${COMPLEXITIES.join(', ')}`);
  if (!Number.isInteger(c.version) || (c.version as number) < 1) errors.push('version must be a positive integer');
  for (const f of ['created', 'updated'] as const) if (!isStr(c[f]) || !ISO_DATE.test(c[f] as string)) errors.push(`${f} must be YYYY-MM-DD`);

  const arr = (field: string, max: number): unknown[] => {
    const v = c[field];
    if (!Array.isArray(v)) { errors.push(`${field} must be a list`); return []; }
    if (v.length > max) errors.push(`${field} has more than ${max} items`);
    return v;
  };
  const strList = (field: string, max: number, maxLen: number) => {
    arr(field, max).forEach((v, i) => {
      if (!isStr(v)) errors.push(`${field}[${i}] must be text`);
      else if (v.length > maxLen) errors.push(`${field}[${i}] is too long`);
    });
  };

  // Authors
  const authors = arr('authors', 20);
  if (authors.length === 0) (mode === 'strict' ? errors : warnings).push('at least one author is required');
  authors.forEach((a, i) => {
    if (!isObj(a) || !isStr(a.name) || !a.name.trim() || a.name.length > 80) errors.push(`authors[${i}] needs a name`);
    else if (!isStr(a.handle) || !ID.test(a.handle)) errors.push(`authors[${i}].handle must be a lowercase slug`);
    if (isObj(a) && a.url !== undefined && !isSafeHttpUrl(a.url)) errors.push(`authors[${i}].url must be http(s)`);
  });

  strList('collections', 6, 60);
  strList('tags', 12, 40);
  strList('users', 12, 200);
  strList('limitations', 20, LIMITS.medium);
  strList('concepts', 6, 80);
  strList('wikipedia', 6, 120);

  arr('components', 30).forEach((x, i) => {
    if (!isObj(x) || !isStr(x.name) || !isStr(x.material) || !isStr(x.role)) errors.push(`components[${i}] needs name, material and role`);
  });
  arr('steps', 20).forEach((x, i) => {
    if (!isObj(x) || !isStr(x.title) || !isStr(x.text)) errors.push(`steps[${i}] needs title and text`);
    else if (x.text.length > LIMITS.medium * 2) errors.push(`steps[${i}].text is too long`);
  });
  arr('diagrams', 8).forEach((x, i) => {
    if (!isObj(x)) { errors.push(`diagrams[${i}] must be an object`); return; }
    if (!isStr(x.id) || !ID.test(x.id)) errors.push(`diagrams[${i}].id must be a slug`);
    if (!DIAGRAM_KINDS.includes(x.kind as never)) errors.push(`diagrams[${i}].kind must be one of ${DIAGRAM_KINDS.join(', ')}`);
    if (!isStr(x.title) || !isStr(x.caption)) errors.push(`diagrams[${i}] needs title and caption`);
    if (!isStr(x.alt) || x.alt.trim().length < 20) errors.push(`diagrams[${i}] needs a text equivalent (alt, 20+ characters)`);
    if (x.src !== undefined && (!isStr(x.src) || !/^[a-z0-9-]+\.svg$/.test(x.src))) errors.push(`diagrams[${i}].src must be a plain .svg file name`);
    if (x.imageUrl !== undefined && !isSafeHttpUrl(x.imageUrl)) errors.push(`diagrams[${i}].imageUrl must be http(s)`);
  });

  // References
  const refIds = new Set<string>();
  arr('references', 60).forEach((r, i) => {
    if (!isObj(r)) { errors.push(`references[${i}] must be an object`); return; }
    if (!isStr(r.id) || !ID.test(r.id)) errors.push(`references[${i}].id must be a slug`);
    else if (refIds.has(r.id)) errors.push(`duplicate reference id "${r.id}"`);
    else refIds.add(r.id);
    if (!isStr(r.title) || !r.title.trim()) errors.push(`references[${i}] needs a title`);
    if (!isStr(r.publisher)) errors.push(`references[${i}] needs a publisher`);
    if (!isSafeHttpUrl(r.url)) errors.push(`references[${i}].url must be an http(s) link`);
    if (!isStr(r.accessed) || !ISO_DATE.test(r.accessed)) errors.push(`references[${i}].accessed must be YYYY-MM-DD`);
  });

  // Claims: the evidence ledger. Every claim is referenced, or explicitly an unverified hypothesis.
  const claimIds = new Set<string>();
  arr('claims', 80).forEach((cl, i) => {
    if (!isObj(cl)) { errors.push(`claims[${i}] must be an object`); return; }
    const id = isStr(cl.id) ? cl.id : `#${i}`;
    if (!isStr(cl.id) || !ID.test(cl.id)) errors.push(`claims[${i}].id must be a slug`);
    else if (claimIds.has(cl.id)) errors.push(`duplicate claim id "${cl.id}"`);
    else claimIds.add(cl.id);
    if (!isStr(cl.text) || !cl.text.trim()) errors.push(`claim "${id}" needs text`);
    else if (cl.text.length > LIMITS.medium) errors.push(`claim "${id}" is too long`);
    if (!CLAIM_STATUSES.includes(cl.status as never)) errors.push(`claim "${id}" status must be referenced or unverified-hypothesis`);
    if (!CONFIDENCES.includes(cl.confidence as never)) errors.push(`claim "${id}" needs a confidence (low, medium or high)`);
    const refs = Array.isArray(cl.refs) ? cl.refs : null;
    if (!refs) { errors.push(`claim "${id}" refs must be a list`); return; }
    if (cl.status === 'referenced' && refs.length === 0) {
      honesty(`claim "${id}" is marked referenced but cites no reference; add one or label it an unverified hypothesis`);
    }
    if (cl.status !== 'referenced' && cl.status !== 'unverified-hypothesis') {
      honesty(`claim "${id}" has neither a reference nor an unverified-hypothesis label`);
    }
    refs.forEach((r) => {
      if (!isStr(r) || !refIds.has(r)) errors.push(`claim "${id}" cites missing reference "${String(r)}"`);
    });
  });

  // Gates
  if (!isObj(c.gates)) errors.push('gates must be an object with six gates');
  else {
    for (const k of GATE_KEYS) {
      const g = (c.gates as Record<string, unknown>)[k];
      if (!isObj(g)) { errors.push(`gate "${k}" is missing`); continue; }
      if (!GATE_STATES.includes(g.state as never)) errors.push(`gate "${k}" state must be one of ${GATE_STATES.join(', ')}`);
      if (!isStr(g.reason) || (g.state !== 'unassessed' && !g.reason.trim())) honesty(`gate "${k}" needs a one-line reason`);
      if (!Array.isArray(g.claimIds)) { errors.push(`gate "${k}" claimIds must be a list`); continue; }
      for (const id of g.claimIds) {
        if (!isStr(id) || !claimIds.has(id)) errors.push(`gate "${k}" cites missing claim "${String(id)}"`);
      }
      if (g.state !== 'unassessed' && g.claimIds.length === 0) honesty(`gate "${k}" is ${String(g.state)} but cites no evidence claim`);
    }
    for (const k of Object.keys(c.gates)) if (!GATE_KEYS.includes(k as never)) errors.push(`unknown gate "${k}"`);
  }

  // Derived class must agree with the rule. Never hand-set.
  if (!FEASIBILITY_CLASSES.includes(c.derivedClass as never)) errors.push('derivedClass is missing or unknown');
  else if (errors.every((e) => !e.startsWith('gate'))) {
    try {
      const expected = deriveClass(c.gates as Card['gates']);
      if (expected !== c.derivedClass) errors.push(`derivedClass is "${c.derivedClass}" but the gate rule gives "${expected}"`);
    } catch {
      errors.push('derivedClass could not be checked');
    }
  }

  // TRL ladder (NASA levels 1-9)
  arr('trl', 20).forEach((t, i) => {
    if (!isObj(t) || !isStr(t.component)) { errors.push(`trl[${i}] needs a component`); return; }
    if (!Number.isInteger(t.level) || (t.level as number) < 1 || (t.level as number) > 9) errors.push(`trl[${i}].level must be an integer 1-9`);
    if (!Array.isArray(t.claimIds)) errors.push(`trl[${i}].claimIds must be a list`);
    else for (const id of t.claimIds) if (!claimIds.has(id as string)) errors.push(`trl[${i}] cites missing claim "${String(id)}"`);
  });

  // Energy budget
  if (c.energyBudget !== undefined) {
    const b = c.energyBudget as unknown;
    if (!isObj(b) || !Array.isArray(b.inputs) || !Array.isArray(b.outputs)) errors.push('energyBudget needs inputs and outputs');
    else {
      const names = new Set<string>();
      (b.inputs as unknown[]).forEach((inp, i) => {
        if (!isObj(inp) || !isStr(inp.key) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(inp.key)) { errors.push(`energyBudget.inputs[${i}].key is invalid`); return; }
        names.add(inp.key);
        if (typeof inp.value !== 'number' || !Number.isFinite(inp.value)) errors.push(`energy input "${inp.key}" needs a numeric value`);
        if (inp.claimId !== undefined && !claimIds.has(inp.claimId as string)) errors.push(`energy input "${inp.key}" cites missing claim "${String(inp.claimId)}"`);
        if (inp.claimId === undefined && !(isStr(inp.assumption) && inp.assumption.trim())) honesty(`energy input "${inp.key}" needs a claim or a stated assumption`);
      });
      (b.outputs as unknown[]).forEach((out, i) => {
        if (!isObj(out) || !isStr(out.key) || !isStr(out.expr)) { errors.push(`energyBudget.outputs[${i}] needs key and expr`); return; }
        try {
          for (const id of identifiers(out.expr)) if (!names.has(id)) errors.push(`energy output "${out.key}" uses unknown name "${id}"`);
        } catch (e) {
          errors.push(`energy output "${out.key}" formula: ${(e as FormulaError).message}`);
        }
        names.add(out.key);
      });
    }
  }

  // Optional art direction
  if (c.art !== undefined) {
    const a = c.art as unknown;
    const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
    const SVG_FILE = /^[a-z0-9-]+\.svg$/;
    if (!isObj(a)) errors.push('art must be an object');
    else {
      if (!ART_LAYOUTS.includes(a.layout as never)) errors.push(`art.layout must be one of ${ART_LAYOUTS.join(', ')}`);
      if (!isObj(a.palette)) errors.push('art.palette needs bg, ink and accent');
      else {
        for (const k of ['bg', 'ink', 'accent'] as const) if (!isStr(a.palette[k]) || !HEX.test(a.palette[k] as string)) errors.push(`art.palette.${k} must be a hex colour`);
        if (a.palette.accent2 !== undefined && (!isStr(a.palette.accent2) || !HEX.test(a.palette.accent2))) errors.push('art.palette.accent2 must be a hex colour');
      }
      for (const k of ['pattern', 'hero'] as const) if (a[k] !== undefined && (!isStr(a[k]) || !SVG_FILE.test(a[k] as string))) errors.push(`art.${k} must be a plain .svg file name`);
      if (a.motif !== undefined && (!isStr(a.motif) || a.motif.length > 30)) errors.push('art.motif must be a short word');
    }
  }

  arr('relatives', 20).forEach((r, i) => {
    if (!isObj(r) || !isStr(r.title) || !isStr(r.note)) errors.push(`relatives[${i}] needs title and note`);
    else if (r.url !== undefined && !isSafeHttpUrl(r.url)) errors.push(`relatives[${i}].url must be http(s)`);
  });

  // Lineage and versions
  if (!isObj(c.lineage)) errors.push('lineage must be an object');
  else if (c.lineage.parent !== undefined) {
    const p = c.lineage.parent as unknown;
    if (!isObj(p) || !isStr(p.id) || !Number.isInteger(p.version) || !isStr(p.title)) errors.push('lineage.parent needs id, version and title');
  }
  const versions = arr('versions', 200);
  if (versions.length === 0) errors.push('versions must record at least one version');
  versions.forEach((v, i) => {
    if (!isObj(v) || !Number.isInteger(v.version) || !isStr(v.date) || !isStr(v.summary)) errors.push(`versions[${i}] needs version, date and summary`);
  });
  if (versions.length && isObj(versions[versions.length - 1]) && (versions[versions.length - 1] as { version: number }).version !== c.version) {
    errors.push('the last entry in versions must match version');
  }

  if (mode === 'strict' && c.status === 'editorial-demo' && !authors.some((a) => isObj(a) && a.handle === 'gatecard-editorial')) {
    errors.push('editorial demo cards must be credited to the GateCard editorial desk, never to an invented person');
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function assertValidCard(input: unknown, where = 'card'): Card {
  const r = validateCard(input, 'strict');
  if (!r.ok) throw new Error(`${where} failed GateCard validation:\n  - ${r.errors.join('\n  - ')}`);
  return input as Card;
}

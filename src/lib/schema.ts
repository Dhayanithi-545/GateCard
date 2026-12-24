import { z } from 'astro/zod';
import { validateCard } from './validate';
import { ROOM_IDS } from '../data/collections';

/** Every problem the build would report for one editorial card. */
export function cardIssues(data: unknown): string[] {
  const r = validateCard(data, 'strict');
  const issues = [...r.errors];
  const d = data as { collections?: unknown };
  if (Array.isArray(d?.collections)) {
    for (const c of d.collections) if (!ROOM_IDS.includes(String(c))) issues.push(`unknown collection "${String(c)}"`);
  }
  return issues;
}

/**
 * The content-collection schema. Honesty is enforced by the build: any issue
 * (an unreferenced claim without an "unverified hypothesis" label, a gate
 * citing a missing claim, a derived class that disagrees with the gate rule,
 * ...) makes `astro build` fail.
 */
export const inventionSchema = z.looseObject({}).superRefine((data, ctx) => {
  for (const message of cardIssues(data)) ctx.addIssue({ code: 'custom', message });
});

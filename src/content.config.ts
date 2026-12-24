import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { validateCard } from './lib/validate';
import { ROOM_IDS } from './data/collections';

// Honesty enforced by the build: every editorial card is run through the
// strict GateCard validator. Any error (an unreferenced claim without an
// "unverified hypothesis" label, a gate citing a missing claim, a derived
// class that disagrees with the gate rule, ...) fails `astro build`.
export function cardIssues(data: unknown, fileId?: string): string[] {
  const r = validateCard(data, 'strict');
  const issues = [...r.errors];
  const d = data as { id?: string; collections?: unknown };
  if (fileId && d.id !== fileId) issues.push(`id "${String(d.id)}" must match the file name "${fileId}"`);
  if (Array.isArray(d.collections)) {
    for (const c of d.collections) if (!ROOM_IDS.includes(String(c))) issues.push(`unknown collection "${String(c)}"`);
  }
  return issues;
}

const inventions = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/inventions' }),
  schema: z.looseObject({}).superRefine((data, ctx) => {
    for (const message of cardIssues(data)) ctx.addIssue({ code: 'custom', message });
  }),
});

export const collections = { inventions };

// Build-time helpers (Astro pages only).
import { getCollection } from 'astro:content';
import type { Card } from './types';

const svgFiles = import.meta.glob('/src/diagrams/**/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export async function getCards(): Promise<Card[]> {
  const entries = await getCollection('inventions');
  for (const e of entries) {
    if ((e.data as Card).id !== e.id) throw new Error(`Card file "${e.id}.json" has id "${(e.data as Card).id}"; they must match.`);
  }
  return entries.map((e) => e.data as unknown as Card).sort((a, b) => a.title.localeCompare(b.title));
}

/** Reviewed SVG markup for an editorial diagram, or null when the file is not there yet. */
export function diagramSvg(cardId: string, src?: string): string | null {
  if (!src) return null;
  const raw = svgFiles[`/src/diagrams/${cardId}/${src}`];
  if (!raw) return null;
  // Strip XML prolog/doctype; the file is reviewed, but never let script through even so.
  const svg = raw.replace(/<\?xml[^>]*>/g, '').replace(/<!DOCTYPE[^>]*>/gi, '').trim();
  if (/<script|\son[a-z]+\s*=|javascript:/i.test(svg)) throw new Error(`Diagram ${cardId}/${src} contains script; refusing to inline it.`);
  return svg;
}

export function cardsByRoom(cards: Card[], room: string): Card[] {
  return cards.filter((c) => c.collections.includes(room));
}

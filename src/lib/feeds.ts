import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import type { Card } from './types';
import { CLASS_LABELS } from './types';

export function cardFeed(ctx: APIContext, title: string, description: string, cards: Card[]) {
  const base = (import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/');
  return rss({
    title,
    description,
    site: new URL(base, ctx.site).toString(),
    items: [...cards]
      .sort((a, b) => b.updated.localeCompare(a.updated))
      .map((c) => ({
        title: c.title,
        description: `${c.tagline} Verdict: ${CLASS_LABELS[c.derivedClass]}.${c.status === 'editorial-demo' ? ' (Editorial demo.)' : ''}`,
        link: `${base}cards/${c.id}/`,
        pubDate: new Date(`${c.updated}T00:00:00Z`),
        categories: c.collections,
        author: c.authors.map((a) => a.name).join(', '),
      })),
    customData: '<language>en</language>',
  });
}

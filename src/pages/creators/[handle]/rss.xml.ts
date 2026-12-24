import type { APIContext } from 'astro';
import { getCards } from '../../../lib/cards';
import { cardFeed } from '../../../lib/feeds';

export async function getStaticPaths() {
  const cards = await getCards();
  const handles = new Map<string, string>();
  for (const c of cards) for (const a of c.authors) handles.set(a.handle, a.name);
  return [...handles].map(([handle, name]) => ({ params: { handle }, props: { name, cards: cards.filter((c) => c.authors.some((a) => a.handle === handle)) } }));
}

export async function GET(ctx: APIContext) {
  const { name, cards } = ctx.props as { name: string; cards: Awaited<ReturnType<typeof getCards>> };
  return cardFeed(ctx, `GateCard: cards by ${name}`, `Every GateCard credited to ${name}.`, cards);
}

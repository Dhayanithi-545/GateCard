import type { APIContext } from 'astro';
import { getCards } from '../lib/cards';
import { cardFeed } from '../lib/feeds';

export async function GET(ctx: APIContext) {
  return cardFeed(ctx, 'GateCard: all exhibits', 'Every exhibit in the GateCard museum of inventions that do not exist yet.', await getCards());
}

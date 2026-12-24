import type { APIContext } from 'astro';
import { getCards, cardsByRoom } from '../../../lib/cards';
import { cardFeed } from '../../../lib/feeds';
import { ROOMS } from '../../../data/collections';

export function getStaticPaths() {
  return ROOMS.map((r) => ({ params: { id: r.id }, props: { room: r } }));
}

export async function GET(ctx: APIContext) {
  const room = ctx.props.room as (typeof ROOMS)[number];
  return cardFeed(ctx, `GateCard: ${room.title}`, room.blurb, cardsByRoom(await getCards(), room.id));
}

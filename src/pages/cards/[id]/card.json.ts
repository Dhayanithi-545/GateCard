import type { APIRoute, GetStaticPaths } from 'astro';
import { getCards } from '../../../lib/cards';

export const getStaticPaths: GetStaticPaths = async () => (await getCards()).map((card) => ({ params: { id: card.id }, props: { card } }));

export const GET: APIRoute = ({ props }) =>
  new Response(JSON.stringify(props.card, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });

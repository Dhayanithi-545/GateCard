import type { APIRoute } from 'astro';
import { getCards } from '../lib/cards';
import { buildSearchDocs } from '../lib/search';

export const GET: APIRoute = async () =>
  new Response(JSON.stringify(buildSearchDocs(await getCards())), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });

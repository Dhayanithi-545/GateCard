import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isMissingSchema, SupabaseProvider } from '../../src/lib/providers/supabase';
import type { Card } from '../../src/lib/types';

const fog = JSON.parse(readFileSync('src/content/inventions/fog-shelter.json', 'utf8')) as Card;

/** A tiny chainable fake of the supabase-js query builder that records calls. */
function fakeClient(responses: Record<string, unknown> = {}) {
  const calls: { table: string; ops: [string, unknown[]][] }[] = [];
  const from = (table: string) => {
    const rec = { table, ops: [] as [string, unknown[]][] };
    calls.push(rec);
    const builder: Record<string, unknown> = {};
    for (const op of ['select', 'insert', 'update', 'upsert', 'delete', 'eq', 'order', 'limit', 'maybeSingle', 'single']) {
      builder[op] = (...args: unknown[]) => { rec.ops.push([op, args]); return builder; };
    }
    builder.then = (res: (v: unknown) => unknown) => res(responses[table] ?? { data: [], error: null });
    return builder;
  };
  const sb = {
    from,
    rpc: vi.fn(async () => ({ data: 3, error: null })),
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'u1', email: 'a@b.c' } } })), signOut: vi.fn() },
    storage: { from: () => ({ upload: vi.fn(async () => ({ data: {}, error: null })), getPublicUrl: (p: string) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/gc-media/${p}` } }) }) },
  };
  return { sb, calls };
}

describe('Supabase provider (mocked client)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('recognises a missing schema', () => {
    expect(isMissingSchema({ code: '42P01' })).toBe(true);
    expect(isMissingSchema({ code: 'PGRST205', message: 'Could not find the table public.gc_profiles' })).toBe(true);
    expect(isMissingSchema({ code: '23505' })).toBe(false);
    expect(isMissingSchema(null)).toBe(false);
  });

  it('writes drafts only to gc_ tables, as the signed-in owner, never as approved', async () => {
    const { sb, calls } = fakeClient({ gc_inventions: { data: { id: 'row1', card: fog, status: 'draft', updated_at: 'now' }, error: null } });
    const p = new SupabaseProvider(sb as never, 'u1');
    await p.saveDraft({ ...fog, id: 'my-fog' });
    expect(calls.every((c) => c.table.startsWith('gc_'))).toBe(true);
    const insert = calls.flatMap((c) => c.ops).find(([op]) => op === 'insert');
    expect(insert).toBeTruthy();
    const row = insert![1][0] as Record<string, unknown>;
    expect(row.owner_id).toBe('u1');
    expect(row.status).toBe('draft');
    expect(row.slug).toBe('my-fog');
  });

  it('refuses writes when signed out', async () => {
    const { sb } = fakeClient();
    const p = new SupabaseProvider(sb as never, null);
    await expect(p.saveDraft(fog)).rejects.toThrow(/Sign in/);
    await expect(p.addComment('editorial:fog-shelter', 'hello')).rejects.toThrow(/Sign in/);
  });

  it('community lists only approved rows', async () => {
    const { sb, calls } = fakeClient({ gc_inventions: { data: [{ id: 'x', card: fog, published_at: '2026-12-24', gc_profiles: { handle: 'asha' } }], error: null } });
    const p = new SupabaseProvider(sb as never, null);
    const list = await p.listCommunity();
    expect(list[0].ownerHandle).toBe('asha');
    expect(calls[0].ops).toContainEqual(['eq', ['status', 'approved']]);
  });

  it('validates comments and uses real follower counts', async () => {
    const { sb } = fakeClient();
    const p = new SupabaseProvider(sb as never, 'u1');
    await expect(p.addComment('editorial:fog-shelter', 'x')).rejects.toThrow(/2 to 4,000/);
    expect(await p.followerCount('invention', 'fog-shelter')).toBe(3);
    expect(sb.rpc).toHaveBeenCalledWith('gc_follower_count', { p_type: 'invention', p_id: 'fog-shelter' });
  });

  it('only uploads re-encoded raster images to the user folder in gc-media', async () => {
    const { sb } = fakeClient();
    const p = new SupabaseProvider(sb as never, 'u1');
    await expect(p.putImage(new Blob(['<svg/>'], { type: 'image/svg+xml' }))).rejects.toThrow(/PNG, JPEG or WebP/);
    const r = await p.putImage(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }));
    expect(r.id.startsWith('u1/')).toBe(true);
    expect(r.url).toMatch(/gc-media\/u1\//);
  });

  it('getProviders falls back to local when Supabase is not configured', async () => {
    vi.resetModules();
    vi.stubEnv('PUBLIC_SUPABASE_URL', '');
    const { getProviders } = await import('../../src/lib/providers/index');
    const s = await getProviders();
    expect(s.provider.kind).toBe('local');
    expect(s.cloudStatus).toBe('off');
  });

  it('getProviders falls back to local when the gc_ tables are missing', async () => {
    vi.resetModules();
    vi.stubEnv('PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
    vi.stubEnv('PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_abcdefghijklmnopqrstuvwxyz');
    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        from: () => ({ select: () => ({ limit: async () => ({ error: { code: 'PGRST205', message: 'Could not find the table public.gc_profiles' } }) }) }),
        auth: { getSession: async () => ({ data: { session: null } }) },
      }),
    }));
    const { getProviders } = await import('../../src/lib/providers/index');
    const s = await getProviders();
    expect(s.provider.kind).toBe('local');
    expect(s.cloudStatus).toBe('schema-missing');
    vi.doUnmock('@supabase/supabase-js');
  });

  it('never treats a secret key as a client key', async () => {
    vi.resetModules();
    vi.stubEnv('PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
    vi.stubEnv('PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_secret_abcdefghijklmnopqrstuvwxyz');
    const cfg = await import('../../src/lib/config');
    expect(cfg.SUPABASE_CONFIGURED).toBe(false);
  });
});

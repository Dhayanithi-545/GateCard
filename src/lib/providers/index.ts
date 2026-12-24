import { SUPABASE_CONFIGURED, SUPABASE_KEY, SUPABASE_URL } from '../config';
import { LocalProvider } from './local';
import type { SupabaseProvider } from './supabase';
import type { DataProvider } from './types';

export interface ProviderState {
  provider: DataProvider;
  /** Present when Supabase is configured and its schema answers, signed in or not. */
  cloud: SupabaseProvider | null;
  signedIn: boolean;
  /** Why the cloud is unavailable, for an honest banner. */
  cloudStatus: 'off' | 'ready' | 'signed-out' | 'schema-missing' | 'unreachable';
}

let cached: Promise<ProviderState> | null = null;
export const local = new LocalProvider();

/**
 * Picks the data provider. Supabase is used only when it is configured, its
 * tables exist, and the user is signed in; otherwise everything falls back to
 * the local IndexedDB provider and the app keeps working. Never throws.
 */
export function getProviders(): Promise<ProviderState> {
  if (cached) return cached;
  cached = (async (): Promise<ProviderState> => {
    // Test seam for e2e: a page-level mock injected before load (never set in production).
    const mock = typeof window !== 'undefined' ? (window as unknown as { __GATECARD_TEST_PROVIDERS__?: ProviderState }).__GATECARD_TEST_PROVIDERS__ : undefined;
    if (mock) return { ...mock, provider: mock.provider ?? local };
    if (!SUPABASE_CONFIGURED) return { provider: local, cloud: null, signedIn: false, cloudStatus: 'off' };
    try {
      const [{ createClient }, { SupabaseProvider, isMissingSchema }] = await Promise.all([import('@supabase/supabase-js'), import('./supabase')]);
      const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } });
      const probe = await Promise.race([
        sb.from('gc_profiles').select('id', { head: true, count: 'exact' }).limit(1),
        new Promise<{ error: { message: string; code?: string } }>((res) => setTimeout(() => res({ error: { message: 'timeout', code: 'timeout' } }), 6000)),
      ]);
      if (probe.error) {
        const status = isMissingSchema(probe.error) ? 'schema-missing' : 'unreachable';
        return { provider: local, cloud: null, signedIn: false, cloudStatus: status };
      }
      const { data } = await sb.auth.getSession();
      const uid = data.session?.user.id ?? null;
      const cloud = new SupabaseProvider(sb, uid);
      return { provider: uid ? cloud : local, cloud, signedIn: !!uid, cloudStatus: uid ? 'ready' : 'signed-out' };
    } catch {
      return { provider: local, cloud: null, signedIn: false, cloudStatus: 'unreachable' };
    }
  })();
  return cached;
}

export function resetProviders() {
  cached = null;
}

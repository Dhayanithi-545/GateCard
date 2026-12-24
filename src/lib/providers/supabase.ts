import type { SupabaseClient } from '@supabase/supabase-js';
import { deriveClass } from '../derive';
import { validateCard } from '../validate';
import type { Card } from '../types';
import type {
  CloudFeatures, Collection, CommentRecord, CommunityCard, DataProvider, DraftRecord, SubmitResult, UserInfo, WatchItem,
} from './types';

/**
 * Supabase-backed provider. Tables, RLS and storage policies live in
 * supabase/setup.sql. Every write is also constrained server-side by RLS;
 * the checks here are for good error messages, not for security.
 */
export const BUCKET = 'gc-media';

type Row = Record<string, unknown>;

export class CloudError extends Error {
  constructor(message: string, readonly code?: string) { super(message); }
}

/** Postgres/PostgREST codes that mean "the schema has not been set up yet". */
export function isMissingSchema(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === '42P01' || err.code === 'PGRST205' || err.code === 'PGRST202' || /relation .* does not exist|Could not find the table/i.test(err.message ?? '');
}

function check<T>(res: { data: T; error: { code?: string; message: string } | null }, what: string): T {
  if (res.error) throw new CloudError(`${what}: ${res.error.message}`, res.error.code);
  return res.data;
}

export class SupabaseProvider implements DataProvider, CloudFeatures {
  readonly kind = 'supabase' as const;
  constructor(private sb: SupabaseClient, private userId: string | null) {}

  private requireUser(): string {
    if (!this.userId) throw new CloudError('Sign in to save to your account.');
    return this.userId;
  }

  // ---------- auth ----------
  async user(): Promise<UserInfo | null> {
    const { data } = await this.sb.auth.getUser();
    if (!data.user) return null;
    const [prof, admin] = await Promise.all([
      this.sb.from('gc_profiles').select('handle, display_name').eq('id', data.user.id).maybeSingle(),
      this.sb.from('gc_admins').select('user_id').eq('user_id', data.user.id).maybeSingle(),
    ]);
    const p = (prof.data ?? {}) as Row;
    return { id: data.user.id, email: data.user.email ?? undefined, handle: p.handle as string | undefined, displayName: p.display_name as string | undefined, isModerator: !!admin.data };
  }
  async signInWithEmail(email: string, redirectTo: string) {
    const { error } = await this.sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
    if (error) throw new CloudError(error.message);
  }
  async signInWithGitHub(redirectTo: string) {
    const { error } = await this.sb.auth.signInWithOAuth({ provider: 'github', options: { redirectTo } });
    if (error) throw new CloudError(error.message);
  }
  async signOut() {
    await this.sb.auth.signOut();
  }

  // ---------- drafts (inventions owned by the user) ----------
  private toDraft(r: Row): DraftRecord {
    const status = r.status as string;
    return {
      card: r.card as Card,
      state: (status === 'draft' ? 'draft' : status) as DraftRecord['state'],
      updatedAt: r.updated_at as string,
      remoteId: r.id as string,
      moderationNote: (r.moderation_note as string | null) ?? undefined,
    };
  }
  async listDrafts() {
    const uid = this.requireUser();
    const rows = check(await this.sb.from('gc_inventions').select('id, card, status, updated_at, moderation_note').eq('owner_id', uid).order('updated_at', { ascending: false }), 'Could not load your drafts') as Row[];
    return rows.map((r) => this.toDraft(r));
  }
  async getDraft(id: string) {
    const uid = this.requireUser();
    const rows = check(await this.sb.from('gc_inventions').select('id, card, status, updated_at, moderation_note').eq('owner_id', uid).eq('slug', id).limit(1), 'Could not load the draft') as Row[];
    return rows[0] ? this.toDraft(rows[0]) : undefined;
  }
  async saveDraft(card: Card, state: DraftRecord['state'] = 'draft') {
    const uid = this.requireUser();
    const clean: Card = { ...card, derivedClass: deriveClass(card.gates) };
    const existing = await this.getDraft(card.id);
    const parentId = card.lineage.parent?.id ?? null;
    const payload = {
      slug: card.id,
      owner_id: uid,
      title: card.title.slice(0, 120),
      card: clean,
      version: card.version,
      parent_ref: parentId,
      parent_version: card.lineage.parent?.version ?? null,
      status: existing && existing.state !== 'draft' && state === 'draft' ? (existing.state === 'rejected' ? 'draft' : existing.state) : state,
    };
    const res = existing?.remoteId
      ? await this.sb.from('gc_inventions').update(payload).eq('id', existing.remoteId).select('id, card, status, updated_at, moderation_note').single()
      : await this.sb.from('gc_inventions').insert(payload).select('id, card, status, updated_at, moderation_note').single();
    return this.toDraft(check(res, 'Could not save') as Row);
  }
  async deleteDraft(id: string) {
    const d = await this.getDraft(id);
    if (d?.remoteId) check(await this.sb.from('gc_inventions').delete().eq('id', d.remoteId), 'Could not delete');
  }
  async submitDraft(id: string): Promise<SubmitResult> {
    const d = await this.getDraft(id);
    if (!d?.remoteId) throw new CloudError('Save the draft first.');
    const v = validateCard({ ...d.card, status: 'community-accepted' }, 'strict');
    if (!v.ok) throw new CloudError(`Not ready to propose yet: ${v.errors.slice(0, 3).join('; ')}`);
    check(await this.sb.from('gc_inventions').update({ status: 'pending', submitted_at: new Date().toISOString() }).eq('id', d.remoteId), 'Could not submit');
    return { kind: 'cloud', message: 'Sent to the curators. It will appear publicly only if a moderator approves it.' };
  }

  // ---------- collections ----------
  async listCollections(): Promise<Collection[]> {
    const uid = this.requireUser();
    const rows = check(await this.sb.from('gc_collections').select('id, slug, title, description, is_public, created_at, updated_at, gc_collection_items(item_ref, title, added_at)').eq('owner_id', uid).order('created_at'), 'Could not load collections') as Row[];
    return rows.map((r) => ({
      id: r.slug as string,
      title: r.title as string,
      description: (r.description as string) ?? '',
      isPublic: !!r.is_public,
      created: r.created_at as string,
      updated: r.updated_at as string,
      items: ((r.gc_collection_items as Row[]) ?? []).map((i) => ({ ref: i.item_ref as Collection['items'][number]['ref'], title: i.title as string, addedAt: i.added_at as string })),
    }));
  }
  async saveCollection(c: Collection) {
    const uid = this.requireUser();
    const row = check(await this.sb.from('gc_collections').upsert({ owner_id: uid, slug: c.id, title: c.title.slice(0, 120), description: c.description.slice(0, 600), is_public: !!c.isPublic }, { onConflict: 'owner_id,slug' }).select('id').single(), 'Could not save collection') as Row;
    check(await this.sb.from('gc_collection_items').delete().eq('collection_id', row.id as string), 'Could not update collection');
    if (c.items.length) {
      check(await this.sb.from('gc_collection_items').insert(c.items.map((i) => ({ collection_id: row.id, item_ref: i.ref, title: i.title.slice(0, 160), added_at: i.addedAt }))), 'Could not update collection');
    }
    return { ...c, updated: new Date().toISOString() };
  }
  async deleteCollection(id: string) {
    const uid = this.requireUser();
    check(await this.sb.from('gc_collections').delete().eq('owner_id', uid).eq('slug', id), 'Could not delete collection');
  }

  // ---------- follows ----------
  async listWatch(): Promise<WatchItem[]> {
    const uid = this.requireUser();
    const rows = check(await this.sb.from('gc_follows').select('target_type, target_id, title, created_at').eq('follower_id', uid), 'Could not load follows') as Row[];
    return rows.map((r) => ({ ref: r.target_id as string, kind: r.target_type as WatchItem['kind'], title: (r.title as string) ?? '', addedAt: r.created_at as string }));
  }
  async watch(item: WatchItem) {
    const uid = this.requireUser();
    check(await this.sb.from('gc_follows').upsert({ follower_id: uid, target_type: item.kind, target_id: item.ref, title: item.title.slice(0, 160) }), 'Could not follow');
  }
  async unwatch(ref: string) {
    const uid = this.requireUser();
    check(await this.sb.from('gc_follows').delete().eq('follower_id', uid).eq('target_id', ref), 'Could not unfollow');
  }
  async followerCount(targetType: string, targetId: string): Promise<number> {
    const res = await this.sb.rpc('gc_follower_count', { p_type: targetType, p_id: targetId });
    if (res.error) return 0;
    return typeof res.data === 'number' ? res.data : 0;
  }

  // ---------- images ----------
  async putImage(blob: Blob) {
    const uid = this.requireUser();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)) throw new CloudError('Only re-encoded PNG, JPEG or WebP images can be uploaded.');
    if (blob.size > 1.5 * 1024 * 1024) throw new CloudError('Image is too large.');
    const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp';
    const path = `${uid}/${crypto.randomUUID()}.${ext}`;
    check(await this.sb.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: false, cacheControl: '31536000' }), 'Upload failed');
    const { data } = this.sb.storage.from(BUCKET).getPublicUrl(path);
    return { id: path, url: data.publicUrl };
  }
  async getImageUrl(id: string) {
    return this.sb.storage.from(BUCKET).getPublicUrl(id).data.publicUrl;
  }

  // ---------- community ----------
  private toCommunity(r: Row): CommunityCard {
    const owner = (r.gc_profiles as Row | null) ?? {};
    return { id: r.id as string, card: r.card as Card, ownerHandle: (owner.handle as string) ?? 'member', publishedAt: (r.published_at as string) ?? (r.updated_at as string), parentId: (r.parent_ref as string | null) ?? null };
  }
  async listCommunity(): Promise<CommunityCard[]> {
    const rows = check(await this.sb.from('gc_inventions').select('id, card, published_at, updated_at, parent_ref, gc_profiles(handle)').eq('status', 'approved').order('published_at', { ascending: false }).limit(200), 'Could not load community cards') as Row[];
    return rows.map((r) => this.toCommunity(r));
  }
  async getCommunity(id: string) {
    const rows = check(await this.sb.from('gc_inventions').select('id, card, published_at, updated_at, parent_ref, gc_profiles(handle)').eq('id', id).eq('status', 'approved').limit(1), 'Could not load the card') as Row[];
    return rows[0] ? this.toCommunity(rows[0]) : undefined;
  }

  // ---------- comments and reports ----------
  async listComments(itemRef: string): Promise<CommentRecord[]> {
    const rows = check(await this.sb.from('gc_comments').select('id, item_ref, body, created_at, gc_profiles(handle)').eq('item_ref', itemRef).eq('status', 'visible').order('created_at').limit(200), 'Could not load comments') as Row[];
    return rows.map((r) => ({ id: r.id as string, itemRef: r.item_ref as string, body: r.body as string, createdAt: r.created_at as string, authorHandle: ((r.gc_profiles as Row | null)?.handle as string) ?? 'member' }));
  }
  async addComment(itemRef: string, body: string) {
    const uid = this.requireUser();
    const text = body.trim();
    if (text.length < 2 || text.length > 4000) throw new CloudError('Comments must be 2 to 4,000 characters.');
    check(await this.sb.from('gc_comments').insert({ item_ref: itemRef, author_id: uid, body: text }), 'Could not post');
  }
  async report(targetType: string, targetId: string, reason: string, details: string) {
    const uid = this.requireUser();
    check(await this.sb.from('gc_reports').insert({ reporter_id: uid, target_type: targetType, target_id: targetId, reason: reason.slice(0, 60), details: details.slice(0, 2000) }), 'Could not send the report');
  }

  // ---------- moderation ----------
  async moderationQueue() {
    const rows = check(await this.sb.from('gc_inventions').select('id, card, submitted_at, gc_profiles(handle)').eq('status', 'pending').order('submitted_at').limit(100), 'Could not load the queue') as Row[];
    return rows.map((r) => ({ id: r.id as string, card: r.card as Card, submittedAt: r.submitted_at as string, ownerHandle: ((r.gc_profiles as Row | null)?.handle as string) ?? 'member' }));
  }
  async moderate(id: string, action: 'approve' | 'reject', note: string) {
    const res = await this.sb.rpc('gc_moderate_invention', { p_id: id, p_action: action, p_note: note.slice(0, 1000) });
    if (res.error) throw new CloudError(res.error.message, res.error.code);
  }
}

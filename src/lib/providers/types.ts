import type { Card } from '../types';

/** A reference to anything that can sit in a collection or a watch list. */
export type ItemRef = `editorial:${string}` | `draft:${string}` | `community:${string}`;

export interface CollectionItem {
  ref: ItemRef;
  /** Cached title so a collection renders without fetching every card. */
  title: string;
  addedAt: string;
}

export interface Collection {
  id: string;
  title: string;
  description: string;
  items: CollectionItem[];
  isPublic?: boolean;
  created: string;
  updated: string;
}

export interface DraftRecord {
  card: Card;
  /** Local workflow state. "proposed" means a submission was opened. */
  state: 'draft' | 'proposed' | 'pending' | 'approved' | 'rejected';
  updatedAt: string;
  /** Supabase row id once synced. */
  remoteId?: string;
  moderationNote?: string;
}

export interface WatchItem {
  ref: string;
  title: string;
  kind: 'creator' | 'collection' | 'invention';
  addedAt: string;
}

export interface StoredImage {
  id: string;
  blob: Blob;
  type: string;
  createdAt: string;
}

export interface UserInfo {
  id: string;
  email?: string;
  handle?: string;
  displayName?: string;
  isModerator?: boolean;
}

export interface CommentRecord {
  id: string;
  itemRef: string;
  authorHandle: string;
  body: string;
  createdAt: string;
}

export interface CommunityCard {
  id: string;
  card: Card;
  ownerHandle: string;
  publishedAt: string;
  parentId?: string | null;
}

export interface SubmitResult {
  kind: 'cloud' | 'github' | 'export';
  /** For github: the prefilled issue URL to open. */
  url?: string;
  message: string;
}

/**
 * Everything the studio needs. LocalProvider (IndexedDB) always works;
 * SupabaseProvider adds accounts, moderation, public collections, follows,
 * comments and reports. Methods a provider cannot support throw
 * NotSupported, and the UI hides those features.
 */
export interface DataProvider {
  readonly kind: 'local' | 'supabase';
  // Drafts and remixes
  listDrafts(): Promise<DraftRecord[]>;
  getDraft(id: string): Promise<DraftRecord | undefined>;
  saveDraft(card: Card, state?: DraftRecord['state']): Promise<DraftRecord>;
  deleteDraft(id: string): Promise<void>;
  submitDraft(id: string): Promise<SubmitResult>;
  // Collections
  listCollections(): Promise<Collection[]>;
  saveCollection(c: Collection): Promise<Collection>;
  deleteCollection(id: string): Promise<void>;
  // Watch list (follows)
  listWatch(): Promise<WatchItem[]>;
  watch(item: WatchItem): Promise<void>;
  unwatch(ref: string): Promise<void>;
  // Images
  putImage(blob: Blob): Promise<{ id: string; url?: string }>;
  getImageUrl(id: string): Promise<string | undefined>;
}

export interface CloudFeatures {
  user(): Promise<UserInfo | null>;
  signInWithEmail(email: string, redirectTo: string): Promise<void>;
  signInWithGitHub(redirectTo: string): Promise<void>;
  signOut(): Promise<void>;
  listCommunity(): Promise<CommunityCard[]>;
  getCommunity(id: string): Promise<CommunityCard | undefined>;
  listComments(itemRef: string): Promise<CommentRecord[]>;
  addComment(itemRef: string, body: string): Promise<void>;
  report(targetType: string, targetId: string, reason: string, details: string): Promise<void>;
  followerCount(targetType: string, targetId: string): Promise<number>;
  moderationQueue(): Promise<{ id: string; card: Card; ownerHandle: string; submittedAt: string }[]>;
  moderate(id: string, action: 'approve' | 'reject', note: string): Promise<void>;
}

export class NotSupported extends Error {}

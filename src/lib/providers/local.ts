import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { deriveClass } from '../derive';
import type { Card } from '../types';
import { buildIssueUrl } from '../submit';
import type { Collection, DataProvider, DraftRecord, StoredImage, SubmitResult, WatchItem } from './types';

interface GateCardDB extends DBSchema {
  drafts: { key: string; value: DraftRecord };
  collections: { key: string; value: Collection };
  watch: { key: string; value: WatchItem };
  images: { key: string; value: StoredImage };
}

export const DB_NAME = 'gatecard';
const DB_VERSION = 1;

let dbp: Promise<IDBPDatabase<GateCardDB>> | null = null;
export function db(): Promise<IDBPDatabase<GateCardDB>> {
  if (!dbp) {
    dbp = openDB<GateCardDB>(DB_NAME, DB_VERSION, {
      upgrade(d) {
        if (!d.objectStoreNames.contains('drafts')) d.createObjectStore('drafts', { keyPath: 'card.id' });
        if (!d.objectStoreNames.contains('collections')) d.createObjectStore('collections', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('watch')) d.createObjectStore('watch', { keyPath: 'ref' });
        if (!d.objectStoreNames.contains('images')) d.createObjectStore('images', { keyPath: 'id' });
      },
      blocking() {
        // Another tab upgraded the schema: close so it can proceed.
        dbp?.then((x) => x.close());
        dbp = null;
      },
    });
  }
  return dbp;
}

export function resetDbHandle() {
  dbp = null;
}

export const today = () => new Date().toISOString().slice(0, 10);
export const now = () => new Date().toISOString();
export const uid = (prefix = '') => `${prefix}${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

const objectUrls = new Map<string, string>();

/** Notify the page chrome (collected count etc.) that local data changed. */
function changed(what: string) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('gatecard:changed', { detail: { what } }));
}

export class LocalProvider implements DataProvider {
  readonly kind = 'local' as const;

  async listDrafts() {
    const all = await (await db()).getAll('drafts');
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async getDraft(id: string) {
    return (await db()).get('drafts', id);
  }
  async saveDraft(card: Card, state: DraftRecord['state'] = 'draft') {
    const prev = await this.getDraft(card.id);
    const rec: DraftRecord = {
      ...prev,
      card: { ...card, derivedClass: deriveClass(card.gates), updated: today() },
      state: prev && state === 'draft' ? prev.state === 'proposed' ? 'proposed' : state : state,
      updatedAt: now(),
    };
    await (await db()).put('drafts', rec);
    changed('drafts');
    return rec;
  }
  async deleteDraft(id: string) {
    await (await db()).delete('drafts', id);
    changed('drafts');
  }
  async submitDraft(id: string): Promise<SubmitResult> {
    const rec = await this.getDraft(id);
    if (!rec) throw new Error('Draft not found');
    const url = buildIssueUrl(rec.card);
    if (!url) return { kind: 'export', message: 'Submissions are not configured. Export the file and send it to the curators.' };
    await (await db()).put('drafts', { ...rec, state: 'proposed', updatedAt: now() });
    changed('drafts');
    return { kind: 'github', url, message: 'A prefilled GitHub issue opens in a new tab. Attach your exported .gatecard.json file there.' };
  }

  async listCollections() {
    const all = await (await db()).getAll('collections');
    return all.sort((a, b) => a.created.localeCompare(b.created));
  }
  async saveCollection(c: Collection) {
    const rec = { ...c, updated: now() };
    await (await db()).put('collections', rec);
    changed('collections');
    return rec;
  }
  async deleteCollection(id: string) {
    await (await db()).delete('collections', id);
    changed('collections');
  }

  async listWatch() {
    return (await db()).getAll('watch');
  }
  async watch(item: WatchItem) {
    await (await db()).put('watch', item);
    changed('watch');
  }
  async unwatch(ref: string) {
    await (await db()).delete('watch', ref);
    changed('watch');
  }

  async putImage(blob: Blob) {
    const id = uid('img-');
    await (await db()).put('images', { id, blob, type: blob.type, createdAt: now() });
    return { id };
  }
  async getImageUrl(id: string) {
    if (objectUrls.has(id)) return objectUrls.get(id);
    const rec = await (await db()).get('images', id);
    if (!rec) return undefined;
    const url = URL.createObjectURL(rec.blob);
    objectUrls.set(id, url);
    return url;
  }
  async getImage(id: string) {
    return (await db()).get('images', id);
  }
  async putImageWithId(img: StoredImage) {
    await (await db()).put('images', img);
  }
  async clearAll() {
    const d = await db();
    await Promise.all((['drafts', 'collections', 'watch', 'images'] as const).map((s) => d.clear(s)));
    changed('all');
  }
}

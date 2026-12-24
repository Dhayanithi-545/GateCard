import { deriveClass } from './derive';
import { cleanText } from './sanitize';
import { validateCard } from './validate';
import type { Card } from './types';
import type { Collection, CollectionItem, DraftRecord, WatchItem } from './providers/types';

/**
 * The .gatecard.json exchange format: everything that lives in the browser,
 * so a user can move devices, hand work to a teacher, or recover after
 * clearing site data. Imports are treated as untrusted input.
 */
export const BUNDLE_FORMAT = 'gatecard-bundle';
export const BUNDLE_VERSION = 1;
export const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
export const MAX_CARD_BYTES = 256 * 1024;
export const MAX_IMAGE_DATA_URL = 2.2 * 1024 * 1024;

export interface BundleImage { id: string; dataUrl: string }

export interface Bundle {
  format: typeof BUNDLE_FORMAT;
  formatVersion: number;
  exportedAt: string;
  drafts: DraftRecord[];
  collections: Collection[];
  watch: WatchItem[];
  images: BundleImage[];
}

export function makeBundle(drafts: DraftRecord[], collections: Collection[], watch: WatchItem[], images: BundleImage[] = []): Bundle {
  return { format: BUNDLE_FORMAT, formatVersion: BUNDLE_VERSION, exportedAt: new Date().toISOString(), drafts, collections, watch, images };
}

export interface ImportReport {
  drafts: DraftRecord[];
  collections: Collection[];
  watch: WatchItem[];
  images: BundleImage[];
  errors: string[];
  skipped: number;
}

const DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const REF = /^(editorial|draft|community):[A-Za-z0-9-]{1,120}$/;
const ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
const DRAFT_STATES = ['draft', 'proposed', 'pending', 'approved', 'rejected'] as const;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Deep-clean every string in a card (control and bidi characters, lengths). */
function cleanCard(card: Card): Card {
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return cleanText(v, 6000);
    if (Array.isArray(v)) return v.map(walk);
    if (isObj(v)) {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        out[k] = walk(val);
      }
      return out;
    }
    return v;
  };
  const c = walk(card) as Card;
  c.status = 'draft';
  c.derivedClass = deriveClass(c.gates);
  return c;
}

/** Parse and validate an imported file. Never throws on bad input: it reports. */
export function parseBundle(text: string): ImportReport {
  const report: ImportReport = { drafts: [], collections: [], watch: [], images: [], errors: [], skipped: 0 };
  if (typeof text !== 'string' || text.length === 0) { report.errors.push('The file is empty.'); return report; }
  if (text.length > MAX_IMPORT_BYTES) { report.errors.push(`The file is larger than ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`); return report; }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    report.errors.push('The file is not valid JSON.');
    return report;
  }

  // A single bare card is accepted too (e.g. a card shared by a friend).
  if (isObj(data) && data.schemaVersion === 1 && !('format' in data)) {
    data = makeBundle([{ card: data as unknown as Card, state: 'draft', updatedAt: new Date().toISOString() }], [], []);
  }
  if (!isObj(data) || data.format !== BUNDLE_FORMAT) { report.errors.push('This is not a GateCard file.'); return report; }
  if (typeof data.formatVersion !== 'number' || data.formatVersion > BUNDLE_VERSION) { report.errors.push('This file was made by a newer version of GateCard.'); return report; }

  const drafts = Array.isArray(data.drafts) ? data.drafts.slice(0, 500) : [];
  for (const [i, d] of drafts.entries()) {
    if (!isObj(d) || !isObj(d.card)) { report.skipped++; report.errors.push(`Draft ${i + 1}: missing card.`); continue; }
    if (JSON.stringify(d.card).length > MAX_CARD_BYTES) { report.skipped++; report.errors.push(`Draft ${i + 1}: card is larger than 256 KB.`); continue; }
    const card = d.card as unknown as Card;
    const v = validateCard({ ...card, status: 'draft' }, 'draft');
    if (!v.ok) { report.skipped++; report.errors.push(`Draft "${cleanText(String(card.title ?? i + 1), 80)}": ${v.errors.slice(0, 3).join('; ')}`); continue; }
    const state = DRAFT_STATES.includes(d.state as never) ? (d.state as DraftRecord['state']) : 'draft';
    report.drafts.push({ card: cleanCard(card), state, updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt.slice(0, 40) : new Date().toISOString() });
  }

  const cols = Array.isArray(data.collections) ? data.collections.slice(0, 200) : [];
  for (const c of cols) {
    if (!isObj(c) || typeof c.id !== 'string' || !ID.test(c.id) || typeof c.title !== 'string') { report.skipped++; continue; }
    const items: CollectionItem[] = (Array.isArray(c.items) ? c.items : [])
      .filter((it): it is Record<string, unknown> => isObj(it) && typeof it.ref === 'string' && REF.test(it.ref))
      .slice(0, 1000)
      .map((it) => ({ ref: it.ref as CollectionItem['ref'], title: cleanText(it.title, 160), addedAt: cleanText(it.addedAt, 40) }));
    report.collections.push({
      id: c.id,
      title: cleanText(c.title, 120) || 'Untitled collection',
      description: cleanText(c.description, 600),
      items,
      created: cleanText(c.created, 40) || new Date().toISOString(),
      updated: cleanText(c.updated, 40) || new Date().toISOString(),
    });
  }

  const watch = Array.isArray(data.watch) ? data.watch.slice(0, 500) : [];
  for (const w of watch) {
    if (!isObj(w) || typeof w.ref !== 'string' || !['creator', 'collection', 'invention'].includes(String(w.kind))) { report.skipped++; continue; }
    report.watch.push({ ref: cleanText(w.ref, 160), title: cleanText(w.title, 160), kind: w.kind as WatchItem['kind'], addedAt: cleanText(w.addedAt, 40) });
  }

  const images = Array.isArray(data.images) ? data.images.slice(0, 100) : [];
  for (const im of images) {
    if (!isObj(im) || typeof im.id !== 'string' || !/^img-[a-z0-9]{1,40}$/.test(im.id) || typeof im.dataUrl !== 'string') { report.skipped++; continue; }
    if (im.dataUrl.length > MAX_IMAGE_DATA_URL || !DATA_URL.test(im.dataUrl)) { report.skipped++; report.errors.push(`Image ${im.id} was rejected (only PNG, JPEG or WebP under 1.5 MB).`); continue; }
    report.images.push({ id: im.id, dataUrl: im.dataUrl });
  }
  return report;
}

/** Fragment sharing (#card=...) for small text-only drafts. Never sent to a server. */
export const MAX_FRAGMENT = 6000;

async function streamToBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}
const toB64Url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64Url = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

export async function encodeFragment(card: Card): Promise<string | null> {
  const lean = { ...card, diagrams: card.diagrams.filter((d) => d.src).map((d) => ({ ...d, imageId: undefined, imageUrl: undefined })) };
  const bytes = new TextEncoder().encode(JSON.stringify(lean));
  let out: string;
  if (typeof CompressionStream !== 'undefined') {
    const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    out = `z.${toB64Url(await streamToBytes(cs))}`;
  } else {
    out = `j.${toB64Url(bytes)}`;
  }
  return out.length <= MAX_FRAGMENT ? out : null;
}

export async function decodeFragment(frag: string): Promise<Card | null> {
  try {
    if (frag.length > MAX_FRAGMENT + 10) return null;
    const [mode, body] = [frag.slice(0, 2), frag.slice(2)];
    let bytes = fromB64Url(body);
    if (mode === 'z.') {
      if (typeof DecompressionStream === 'undefined') return null;
      const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      bytes = await streamToBytes(ds);
      if (bytes.length > MAX_CARD_BYTES) return null;
    } else if (mode !== 'j.') return null;
    const card = JSON.parse(new TextDecoder().decode(bytes));
    const v = validateCard({ ...card, status: 'draft' }, 'draft');
    return v.ok ? cleanCard(card) : null;
  } catch {
    return null;
  }
}

import MarkdownIt from 'markdown-it';
import type DOMPurifyType from 'dompurify';

// Untrusted text pipeline:
//  1. markdown-it with html:false (raw HTML is escaped, never parsed);
//  2. markdown-it's validateLink drops javascript:, vbscript:, file: and
//     non-image data: links; we additionally allow only http(s), mailto and
//     relative links;
//  3. in the browser, DOMPurify sanitises the result (defence in depth).
// Every external link gets rel="noopener noreferrer nofollow ugc".

const md = new MarkdownIt({ html: false, linkify: true, typographer: true, breaks: false });

const SAFE_LINK = /^(https?:|mailto:|#|\/(?!\/)|\.\/)/i;
md.validateLink = (url: string) => SAFE_LINK.test(url.trim());

// No images from markdown at all: user images go through the re-encode path.
md.disable(['image']);

const defaultLinkOpen = md.renderer.rules.link_open ?? ((tokens, idx, opts, _env, self) => self.renderToken(tokens, idx, opts));
md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
  const t = tokens[idx];
  const href = t.attrGet('href') ?? '';
  if (/^https?:/i.test(href)) {
    t.attrSet('rel', 'noopener noreferrer nofollow ugc');
    t.attrSet('target', '_blank');
  }
  return defaultLinkOpen(tokens, idx, opts, env, self);
};

let purifier: typeof DOMPurifyType | null = null;
/** Lets the browser (or tests, with jsdom) plug in DOMPurify. */
export function setPurifier(p: typeof DOMPurifyType | null) {
  purifier = p;
  if (p) {
    p.addHook('afterSanitizeAttributes', (node) => {
      if (node.tagName === 'A') {
        const href = node.getAttribute('href') ?? '';
        if (!SAFE_LINK.test(href)) node.removeAttribute('href');
        if (/^https?:/i.test(href)) {
          node.setAttribute('rel', 'noopener noreferrer nofollow ugc');
          node.setAttribute('target', '_blank');
        }
      }
    });
  }
}

const PURIFY_CONFIG = {
  ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'a', 'h3', 'h4', 'hr', 'sup', 'sub', 's'],
  ALLOWED_ATTR: ['href', 'rel', 'target'],
  ALLOW_DATA_ATTR: false,
};

export function renderMarkdown(src: string, opts: { inline?: boolean } = {}): string {
  const text = typeof src === 'string' ? src.slice(0, 20000) : '';
  const html = opts.inline ? md.renderInline(text) : md.render(text);
  return purifier ? (purifier.sanitize(html, PURIFY_CONFIG) as unknown as string) : html;
}

/** Plain-text cleanup for single-line fields: strip control chars, collapse whitespace, cap length. */
export function cleanText(v: unknown, max = 600): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g, '').slice(0, max);
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

// ---------- Images (browser only) ----------

export const IMAGE_LIMITS = {
  maxBytes: 5 * 1024 * 1024, // input file cap
  maxOutputBytes: 1.5 * 1024 * 1024, // after re-encode
  maxDimension: 2000,
  types: ['image/png', 'image/jpeg', 'image/webp'] as const,
};

/** Magic-byte sniffing: the file's declared type is not trusted. */
export function sniffImageType(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  return null;
}

export class ImageRejected extends Error {}

/**
 * Validate and re-encode an untrusted image through a canvas. Re-encoding
 * strips metadata (EXIF location), embedded payloads and polyglot tricks.
 * SVG is rejected outright: it can carry script.
 */
export async function reencodeImage(file: Blob): Promise<Blob> {
  if (file.size > IMAGE_LIMITS.maxBytes) throw new ImageRejected(`Image is larger than ${IMAGE_LIMITS.maxBytes / 1024 / 1024} MB`);
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const type = sniffImageType(head);
  if (!type) throw new ImageRejected('Only PNG, JPEG or WebP images are accepted (SVG is not, because it can carry script)');
  const bitmap = await createImageBitmap(file).catch(() => { throw new ImageRejected('The image could not be decoded'); });
  const scale = Math.min(1, IMAGE_LIMITS.maxDimension / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageRejected('Canvas is unavailable');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  const outType = type === 'image/png' ? 'image/png' : 'image/webp';
  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, outType, 0.86));
  if (!blob) throw new ImageRejected('The image could not be re-encoded');
  if (blob.size > IMAGE_LIMITS.maxOutputBytes) {
    const smaller: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/webp', 0.7));
    if (!smaller || smaller.size > IMAGE_LIMITS.maxOutputBytes) throw new ImageRejected('The image is still too large after compression');
    return smaller;
  }
  return blob;
}

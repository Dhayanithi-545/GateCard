// Image input: a data URL ("data:image/jpeg;base64,...") produced by a client-side
// canvas resize. Only JPEG and WebP are accepted, checked by magic bytes.

import { HttpError } from "./errors.ts";
import { sha256Hex } from "./crypto.ts";
import type { ImageInput } from "./llm.ts";

export const MAX_IMAGE_BYTES = 1_500_000; // 1.5 MB decoded
/** Base64 grows data by 4/3; plus the data-URL prefix and JSON overhead. */
export const MAX_IMAGE_DATAURL_CHARS = Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 64;

const DATA_URL_RE = /^data:(image\/(?:jpeg|jpg|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

export type DecodedImage = ImageInput & { bytes: number; sha256: string };

export function sniffMime(b: Uint8Array): "image/jpeg" | "image/webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (
    b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) return "image/webp";
  return null;
}

export async function decodeImage(dataUrl: string): Promise<DecodedImage> {
  const m = dataUrl.match(DATA_URL_RE);
  if (!m) throw new HttpError("bad_request", "image must be a base64 data URL of type image/jpeg or image/webp.");
  const base64 = m[2];
  let bytes: Uint8Array;
  try {
    const bin = atob(base64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } catch {
    throw new HttpError("bad_request", "image is not valid base64.");
  }
  if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError("payload_too_large", "image is larger than 1.5 MB. Resize it before upload (max 1600 px).");
  if (bytes.length < 100) throw new HttpError("bad_request", "image is too small.");
  const mime = sniffMime(bytes);
  if (!mime) throw new HttpError("unsupported_media_type", "image content is not JPEG or WebP.");
  return { mime, base64, bytes: bytes.length, sha256: await sha256Hex(bytes) };
}

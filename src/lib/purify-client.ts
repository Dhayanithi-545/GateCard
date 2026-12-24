// Browser-only: plug DOMPurify into the markdown pipeline (defence in depth).
import DOMPurify from 'dompurify';
import { setPurifier } from './sanitize';

let done = false;
export function ensurePurifier() {
  if (done || typeof window === 'undefined') return;
  setPurifier(DOMPurify);
  done = true;
}
ensurePurifier();

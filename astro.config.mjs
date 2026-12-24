// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { loadEnv } from 'vite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Reviewed diagram SVGs carry their own <style> blocks. Hash each one so the
// CSP can allow exactly those styles and nothing else inline.
function diagramStyleHashes(dir = 'src/diagrams') {
  const out = new Set();
  const walk = (d) => {
    let names = [];
    try { names = readdirSync(d); } catch { return; }
    for (const n of names) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (n.endsWith('.svg')) {
        const svg = readFileSync(p, 'utf8');
        for (const m of svg.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
          out.add('sha256-' + createHash('sha256').update(m[1], 'utf8').digest('base64'));
        }
      }
    }
  };
  walk(dir);
  return [...out];
}

// Public, build-time configuration. The Supabase anon key is a public key:
// Row Level Security in supabase/migrations protects the data.
const env = loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), 'PUBLIC_');
const supabaseUrl = process.env.PUBLIC_SUPABASE_URL || env.PUBLIC_SUPABASE_URL || '';
let supabaseOrigin = '';
try {
  if (supabaseUrl) supabaseOrigin = new URL(supabaseUrl).origin;
} catch {
  supabaseOrigin = '';
}

const SITE = process.env.GATECARD_SITE || 'https://dhayanithi-545.github.io';
const BASE = process.env.GATECARD_BASE ?? '/GateCard';

const connect = ["'self'", 'https://api.openalex.org', 'https://en.wikipedia.org'];
const img = ["'self'", 'data:', 'blob:'];
if (supabaseOrigin) {
  connect.push(supabaseOrigin, supabaseOrigin.replace('https://', 'wss://'));
  img.push(supabaseOrigin);
}

export default defineConfig({
  site: SITE,
  base: BASE,
  trailingSlash: 'always',
  output: 'static',
  integrations: [react()],
  build: { inlineStylesheets: 'never' },
  // Never inline fonts or images as data: URIs (the CSP allows fonts from 'self' only).
  vite: { build: { assetsInlineLimit: 0 } },
  security: {
    csp: {
      algorithm: 'SHA-256',
      directives: [
        "default-src 'self'",
        `img-src ${img.join(' ')}`,
        `connect-src ${connect.join(' ')}`,
        "font-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-src 'none'",
        "worker-src 'self'",
        "manifest-src 'self'",
      ],
      scriptDirective: { resources: ["'self'"] },
      styleDirective: {
        resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }],
        hashes: diagramStyleHashes(),
      },
    },
  },
});

// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { loadEnv } from 'vite';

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
      styleDirective: { resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }] },
    },
  },
});

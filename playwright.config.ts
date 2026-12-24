import { defineConfig } from '@playwright/test';

// Runs against the built site (`npm run build` first). Uses an installed
// browser channel because Playwright's own Chromium download may be blocked:
// set PW_CHANNEL=msedge (Windows) or chrome. Unset = Playwright's Chromium.
const port = Number(process.env.PW_PORT ?? 4330);

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}/GateCard/`,
    channel: process.env.PW_CHANNEL || undefined,
    acceptDownloads: true,
    trace: 'off',
  },
  webServer: {
    command: `npx astro preview --port ${port} --force`,
    url: `http://localhost:${port}/GateCard/`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});

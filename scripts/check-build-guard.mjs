// Proves the build itself refuses a dishonest card: copies a bad fixture into
// the content folder, runs `astro build`, expects failure, then cleans up.
// Run: node scripts/check-build-guard.mjs   (takes about a minute)
import { copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const target = 'src/content/inventions/zz-bad-fixture.json';
const fixtures = ['bad-unreferenced-claim.json', 'bad-gate-missing-claim.json', 'bad-derived-class.json'];
let failures = 0;
for (const f of fixtures) {
  const card = JSON.parse((await import('node:fs')).readFileSync(`tests/fixtures/${f}`, 'utf8'));
  card.id = 'zz-bad-fixture';
  (await import('node:fs')).writeFileSync(target, JSON.stringify(card));
  try {
    const r = spawnSync('npx', ['astro', 'build'], { encoding: 'utf8', shell: true });
    const out = `${r.stdout}\n${r.stderr}`;
    if (r.status === 0) { console.error(`FAIL: build passed with ${f}`); failures++; }
    else console.log(`ok: build failed as expected for ${f}: ${(out.match(/(cites no reference|cites missing claim|gate rule gives)[^\n]*/) ?? ['(see output)'])[0]}`);
  } finally {
    rmSync(target, { force: true });
  }
}
void copyFileSync;
process.exit(failures ? 1 : 0);

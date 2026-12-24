# GateCard build log

GateCard: "The Internet of Things That Don't Exist". A museum of inventions that don't exist yet, where every invention gets a shareable GateCard with six feasibility gates.

## 2026-12-24: research
- The repo was empty on GitHub. I cloned it to `projects/GateCard` and set up the `main` branch.
- Research is in `RESEARCH_AND_PRODUCT_DECISIONS.md`; section 14 records the owner's later changes.

## 2026-12-24: build

### Decisions
- **Astro 7.5.3** builds a static site; React 19 islands handle the interactive parts. Astro's built-in CSP hashes inline scripts, and the reviewed diagram `<style>` blocks are hashed in `astro.config.mjs`. Fonts are self-hosted, and `assetsInlineLimit: 0` keeps them out of `data:` URIs.
- **One validator** (`src/lib/validate.ts`) serves three callers: the build (strict), the studio and imports (draft mode, where honesty gaps are warnings), and cloud submission (strict).
- The content collection schema (`src/lib/schema.ts`) runs the strict validator, so a dishonest card fails `astro build`. `scripts/check-build-guard.mjs` proves this with three bad fixtures.
- **Derivation rule order** puts a closed non-physics gate or an unassessed gate before "ajar" (see decisions section 14.6).
- **Formula evaluator** is a hand-written parser (no `eval`). Unary minus binds tighter than `^`; this is documented in the tests.
- **Collections and the watch list stay local-first** (IndexedDB) even when signed in. Drafts can also go to the cloud on submit. This keeps the "Collected" counter honest and simple.
- **Supabase**: `gc_` prefix on everything (shared project), `gc_admins` for moderation, and a guard trigger so owners cannot approve their own work. Profiles are created automatically on sign-up, and that trigger swallows errors so it never blocks the other apps.
- **AI**: built against the wrapped envelope in `docs/AI_GATEWAY.md`. A health-check GET decides whether AI UI appears. Network errors, 404, 5xx, `not_configured` and `upstream_unavailable` all mean "hide". A 429 shows the retry time.
- **Content**: 10 editorial cards are mine, with references verified by two research subagents and by me (Wikipedia REST checks). 16 more cards, plus all diagrams, patterns and hero art, came from helper agents working in parallel in the same repo.

### Milestones (commits on `main`, all pushed)
- 01b6837 Scaffold, data model, validator, first card
- 8181393 Nine more editorial cards. The first push failed with a connection reset; it was re-pushed.
- 3dda2bd `art` schema
- 4bf6798 Layout, home, halls, catalogue, interactive card pages
- b65efcb Remix studio, draft view, cabinet, AI co-inventor, Pages workflow
- f946a21 Supabase `setup.sql` (gc_ schema, RLS, storage, seed)
- 31d8f27 Art-directed layouts, meter, gate locks, before/after, AI study tools
- 177996f Method, contribute, policy, feeds, community, moderation, issue forms
- f6ebcf3 Unit and e2e tests, AI client on the final contract. This is the first green Pages deploy.
- f28bc7b `seed_update.sql` for the 12 newer cards
- 6eff781 Docs, e2e fixes, diagram part-selection fix (CI deploy succeeded)
- 3b586cd Site-wide Open Graph image; 89ec283 ignore Playwright output

### Tests
- `npm test`: 88 unit tests passing (vitest).
- `npm run test:guard`: the build failed as expected on all 3 bad fixtures.
- SQL: `setup.sql` and `seed_update.sql` each ran twice in PGlite with stubbed auth and storage. RLS behaviour was exercised: forced draft status, a cross-owner insert refused, self-approval blocked, and admin approval working.
- e2e (Playwright with installed Edge, `PW_CHANNEL=msedge`): 9 of 9 passing against the built site. The suite covers no third-party requests on load across all 26 card pages, CSP plus the "Editorial demo" badge plus no fake counts, browse, typo-tolerant search, the sandbox, calculator and diagram, the collect, remix, export, clear and import flow with lineage intact, a hostile import, no horizontal scroll at 360px, and no-JS rendering. While writing it I found and fixed a bug: clicking a part in the diagram list after hovering it deselected the part.

### Deploy
- GitHub Pages is live at https://dhayanithi-545.github.io/GateCard/ (run 51614295295 succeeded).
- The earlier runs failed because vitest exits 1 when no test files exist.

### Known limitations / remaining work
- Supabase and AI paths were tested with mocks and PGlite only. They are untested against the live project, because the owner holds the keys.
- There is no per-card OG image, only a site-wide one.
- Lighthouse scores have not been measured in CI.

## 2026-12-24: sign-in made findable (owner feedback)
- Every page's header now has a **Sign in** link, also in the mobile menu. Once signed in it becomes an avatar and handle with a menu: My studio, My collections, Account, Moderation (admins only), Sign out.
- There is a dedicated page at `/GateCard/account/`, and the studio's `#account` section still works. The page offers an email magic link and "Continue with GitHub". It shows states for sending, "check your email", signed in, plain-language errors, and "accounts not configured" with the local fallback.
- The return path is a validated `?next=` parameter: a same-site path inside the base, so off-site and protocol-relative values fall back to the studio.
- The editor (propose) and comments now show "Sign in" prompts when accounts exist.
- e2e: 6 new tests in `tests/e2e/account.spec.ts`. They run against a mocked provider via a `window.__GATECARD_TEST_PROVIDERS__` hook. All 15 e2e tests and all 88 unit tests pass.
- Environment note: on this machine vitest must run from an upper-case `D:\` working directory. With `d:\` it loads two copies of the runner and reports "no tests". CI is unaffected.

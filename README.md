# GateCard

*The Internet of Things That Don't Exist.*

GateCard is a museum of inventions that do not exist yet. Each exhibit stands behind **six gates** (Physics, Materials, Energy, Safety, Cost and manufacturability, Ethics and society), and each gate shows the evidence that holds it open, ajar or closed. Visitors explore the exhibits, play with their diagrams and calculators, collect cards, and remix them into their own GateCards. Remixes keep their lineage.

**Live demo:** https://dhayanithi-545.github.io/GateCard/

**Sign in:** https://dhayanithi-545.github.io/GateCard/account/ (or use **Sign in** at the top right of any page). Accounts are optional: browsing, remixing and collecting work without one.

> Every exhibit on the site today is an **editorial demo** written by the GateCard desk and labelled as one. There are no invented creators, likes, follower counts or comments.

---

## The gate model

| Gate | The question it asks |
|---|---|
| Physics | Does it break a known law of nature? |
| Materials | Do the materials exist, at the scale needed? |
| Energy | Is there enough energy, where and when it is needed? |
| Safety | Can it be made safe for users and bystanders? |
| Cost and manufacturability | Could it be built and maintained at a sane cost? |
| Ethics and society | Who could be harmed, excluded or surveilled? |

Each gate is **Open**, **Ajar**, **Closed** or **Unassessed**. It gives a one-line reason and cites claims from the card's **evidence ledger**. Every claim is either *referenced*, citing a source a curator checked, or explicitly an *unverified hypothesis* with a confidence level.

The **feasibility label is derived, never hand-set**. These rules are applied in order (`src/lib/derive.ts`):

1. Physics closed → **Violates known constraints**
2. All six open → **Established science**
3. Any other gate closed, or any gate unassessed → **Speculative**
4. Otherwise, everything open or ajar with at least one ajar → **Engineering extrapolation**

`astro build` **fails** if any card breaks these rules:

- a claim has no reference and no unverified-hypothesis label;
- a gate cites a missing claim;
- a stored label disagrees with the rule;
- an editorial demo is credited to an invented person.

Technology readiness levels quote [NASA ESTO](https://esto.nasa.gov/trl) (a US government work).

## Features

- **Museum**: a home page laid out as an exhibition, six themed halls, a typo-tolerant catalogue (MiniSearch) with filters by hall, verdict and closed gate, RSS feeds, and a print stylesheet.
- **Art-directed GateCards**: each card has its own palette, pattern and hero illustration, and uses one of six page compositions (blueprint, specimen, poster, comic, timeline, exploded).
- **Visual explanations**:
  - explorable diagrams: tap or hover a part for its role and material, step through "how it works", and pull exploded-view layers apart with a slider;
  - a before/after slider;
  - a flip card (front: the pitch, back: the evidence);
  - an animated feasibility meter;
  - padlock gates that snap shut;
  - scroll-driven reveals;
  - cross-document View Transitions.
- **"What would it take?" sandbox**: flip gates and watch the derived label respond. It is clearly a sandbox and never changes the official verdict.
- **Live calculators**: deterministic energy and physics budgets with sliders. Each formula is shown, and every input cites a ledger claim or is a stated assumption.
- **Live research panel**: OpenAlex works and Wikipedia summaries, fetched only when you scroll to the panel, cached for the session and labelled as unreviewed external data.
- **Remix studio** (React):
  - fork any card, with attribution locked to the original;
  - reorder components, steps, sources and claims by drag and drop (keyboard and touch supported);
  - edit gates and watch the verdict change live;
  - upload images, re-encoded through a canvas;
  - see a live flippable preview and an honesty checklist;
  - keep version history;
  - share a link with the whole draft inside the URL fragment;
  - export to a file.
- **Cabinet**: collect cards onto shelves, then export and import everything as one `.gatecard.json` file.
- **Optional cloud (Supabase)**: magic-link and GitHub sign-in, a moderated submission queue, a community wing showing only approved work, comments, reports, follows with real counts only, and image storage. Without configuration, everything falls back to the browser (IndexedDB) and GitHub Issue Forms.
- **Optional AI (Groq via a Supabase Edge Function)**: an AI co-inventor, a gate pre-check, "Explain like I'm 10", a 3-question quiz and suggested relatives. Every output is labelled "AI suggestion, not verified". AI claims can enter the ledger only as unverified hypotheses. All AI features hide when the gateway is unavailable.

## Run, build and test (fresh clone)

Requirements: Node 22 or newer (developed on Node 24, npm 11).

```bash
git clone https://github.com/Dhayanithi-545/GateCard.git
cd GateCard
npm ci
npm run dev          # http://localhost:4321/GateCard/
npm test             # 88 unit tests (vitest)
npm run build        # static site in dist/; fails on any dishonest card
npm run preview      # serve dist/
npm run test:guard   # proves the build rejects bad fixtures (takes about a minute)
```

End-to-end tests (Playwright) run against the built site. If Playwright's own Chromium cannot be downloaded on your network, use an installed browser:

```bash
npm run build
PW_CHANNEL=msedge npm run test:e2e     # or PW_CHANNEL=chrome
```

### Optional configuration

Copy `.env.example` to `.env`. All values are public and ship to the browser:

| Variable | Purpose |
|---|---|
| `PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The **publishable** key (`sb_publishable_...`). `PUBLIC_SUPABASE_ANON_KEY` is accepted as a fallback for older projects. **Never use the secret key.** The app refuses keys that start with `sb_secret_`. |
| `PUBLIC_SUBMIT_REPO` | The `owner/repo` that receives "Propose on GitHub" issues. Leave it empty to hide that button. |

## Deploying to GitHub Pages

`.github/workflows/deploy.yml` runs the unit tests and then builds with `withastro/action@v6` and deploys with `actions/deploy-pages@v5` on every push to `main`. `site` and `base` are set for `https://dhayanithi-545.github.io/GateCard/` in `astro.config.mjs`.

At build time the workflow reads `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY` from repository **secrets**, falling back to repository **variables**. In GitHub, go to Settings → Pages and set Source to **GitHub Actions**.

## Setting up Supabase (optional)

GateCard shares a Supabase project with other apps, so every object it creates is prefixed `gc_` (storage bucket: `gc-media`). It never touches `ss_`, `tat_` or `ai_` objects.

1. **Run the SQL.** Open the project dashboard and click **SQL Editor** → **New query**. Paste the whole of [`supabase/setup.sql`](supabase/setup.sql) and click **Run**. It is safe to run again; it creates or replaces only `gc_` objects.
   - If you already ran an earlier `setup.sql`, run [`supabase/seed_update.sql`](supabase/seed_update.sql) instead. It adds the newer editorial cards.
2. **Get the URL and key.**
   - **Project URL:** from the **Connect** button, or from your dashboard address (`/project/<ref>` → `https://<ref>.supabase.co`).
   - **Key:** on the **API Keys** page, copy the **Publishable key**. **Never use the secret key.**
   - Add both to the GitHub repo under Settings → Secrets and variables → Actions, as `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. **Set the URLs.** Go to **Authentication** → **URL Configuration**. Set **Site URL** to `https://dhayanithi-545.github.io/GateCard/`, then add `https://dhayanithi-545.github.io/GateCard/**` under **Redirect URLs**. For local development, also add `http://localhost:4321/GateCard/**`.
4. **Turn on email magic links.** Go to **Authentication** → **Sign In / Providers** → **Email**, enable it, and make sure "Email OTP / magic link" is allowed. The default email sender has a low hourly limit; add custom SMTP for real traffic.
5. **Turn on GitHub sign-in.**
   - In GitHub, go to Settings → Developer settings → **OAuth Apps** → **New OAuth App**. Set Homepage URL to `https://dhayanithi-545.github.io/GateCard/` and Authorization callback URL to `https://<ref>.supabase.co/auth/v1/callback`. Create the app and copy the Client ID and a new Client Secret.
   - In Supabase, go to **Authentication** → **Sign In / Providers** → **GitHub**, enable it, paste the Client ID and Client Secret, and save.
6. **Make yourself a moderator.** In the SQL Editor, run:
   ```sql
   insert into public.gc_admins (user_id) select id from auth.users where email = 'you@example.org';
   ```
   This works after you have signed in once.
7. **Redeploy** by pushing to `main` or re-running the workflow. The Community link appears in the navigation once the build has the URL and key.

What the SQL sets up:

- RLS on every table. The public reads approved work only. Owners edit their own drafts and can never approve them. Only `gc_admins` moderate, through `gc_moderate_invention`. Members can insert reports but cannot read them.
- Version history and remix lineage are stored per invention.
- A sign-up trigger that creates `gc_profiles` and never blocks other apps.
- The `gc-media` bucket: public read, PNG/JPEG/WebP up to 1.5 MB, one folder per user.
- A seed of the editorial demo cards.

To regenerate the SQL after cards change, run `npm run supabase:sql`. The schema itself lives in `supabase/migrations/0001_gc_schema.sql`.

If the env vars are missing, or the tables do not exist yet, the app detects it and keeps working locally.

## Submissions and moderation

- **Submitting means proposing, not publishing.** Without an account, "Propose to the curators" opens a prefilled GitHub Issue Form. The submitter needs their own GitHub account. With Supabase configured and the user signed in, the card goes to the moderation queue (`/moderation/`, `gc_admins` only).
- Issue forms live in `.github/ISSUE_TEMPLATE/`: submit an invention, submit a remix, claim correction and report. There is also a plain Markdown fallback. Read the content policy at `/policy/`.
- Accepted editorial cards are added as JSON in `src/content/inventions/` through a pull request, so git history is the version history. Diagrams and art go in `src/diagrams/<card id>/`.
- **User content is untrusted.**
  - Markdown is rendered with `html: false`, then sanitised with DOMPurify, and links are restricted to http(s), mailto and relative URLs.
  - Imports are size-capped and validated, with control and bidi characters stripped and prototype keys dropped.
  - Images are checked by magic bytes and re-encoded through a canvas. SVG uploads are refused.
  - A strict CSP comes from Astro's hashed `script-src 'self'`, and the reviewed diagram `<style>` blocks are hashed too.

## Data and licences

- **Cards** (editorial and submitted): [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- **Code**: MIT.
- **NASA TRL definitions**: NASA ESTO, a US government work.
- **Live data**: [OpenAlex](https://openalex.org) metadata is CC0. Wikipedia summaries are CC BY-SA and are attributed in the panel.
- **Fonts** (self-hosted, OFL): Gloock, Hanken Grotesk, IBM Plex Mono.
- **References**: every reference in a card was checked by a person on the date shown in the card.

## Limits

- Stored "Editorial demo" figures come from the cited sources. Calculators are back-of-envelope models with stated assumptions, not engineering analyses.
- The live panel depends on OpenAlex's per-IP daily budget without a key, and on Wikipedia availability. It degrades gracefully.
- Cloud and AI features need the owner's Supabase project, the SQL above and the deployed `gatecard-ai` function (see [`docs/AI_GATEWAY.md`](docs/AI_GATEWAY.md)).
- Open Graph images are one site-wide image. Visitors can download a per-card PNG from the share menu, but per-card OG images are not generated.

## Next steps

- A remix tree visualisation once any card has five or more descendants.
- Per-card Open Graph images rendered at build time.
- Public collections pages, and cloud sync for local collections.
- Turnstile on the AI gateway and on the forms once traffic warrants it.

See `RESEARCH_AND_PRODUCT_DECISIONS.md` for the product thesis and `BUILD_LOG.md` for decisions and history.

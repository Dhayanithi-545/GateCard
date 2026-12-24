# GATECARD: Research and Product Decisions

*"The Internet of Things That Don't Exist"*. Research date: 2026-12-24. Every source below was opened directly or seen in search results on that date. Where a page could not be opened, this doc says so. Version numbers come from the npm registry's `latest` tag on that date.

---

## 1. Sources (all accessed 2026-12-24)

**Competitors and references**
- Wikipedia, List of hypothetical technologies: https://en.wikipedia.org/wiki/List_of_hypothetical_technologies (opened)
- Atlas of the Future: https://atlasofthefuture.org/ (opened; it showed only a "paused / new stage" notice in Catalan)
- Technovelgy (direct fetch failed; seen via results): https://jerz.setonhill.edu/?p=2820 , https://ask.slashdot.org/story/06/07/29/0232209/an-encyclopedia-of-sci-fi-technology , https://boingboing.net/2011/04/26/timeline-of-science.html
- Museum of Failure (direct fetch refused): https://en.wikipedia.org/wiki/Museum_of_Failure , https://www.smithsonianmag.com/smart-news/the-museum-of-failure-celebrates-some-of-the-worlds-biggest-flops-180981896/
- Bartosz Ciechanowski (ciechanowski.com returned 403; seen via results): https://ciechanow.ski/page/5/ , https://boingboing.net/2022/05/06/excellent-interactive-explanation-of-how-mechanical-watches-work.html
- Hackaday.io: https://hackaday.io/ , https://hackaday.io/project/46 (results)
- Thingiverse remix research: https://www.cs.ucr.edu/~epapalex/papers/websci14-3dprinting.pdf , https://ilab.ucalgary.ca/static/publications/chi-2015-oehlberg.pdf , https://3dprintingindustry.com/news/3d-remix-culture-120465/ , https://bonnee.github.io/blog/thingiverse-remixes-fix/ (results)
- Printables remix and licence disputes: https://hackaday.com/2025/01/09/3dbenchy-starts-enforcing-its-no-derivatives-license , https://all3dp.com/4/3dbenchy-is-public-domain-now/ (results). Direct fetch of printables.com failed.
- Instructables: https://www.Wikipedia.com/wiki/Instructables , https://www.autodesk.com/company/legal-notices-trademarks/terms-of-service-autodesk360-web-services/special-service-terms-for-instructables (results)
- Quirky: https://Www.Wikipedia.org/wiki/Quirky_(company) , https://d3.harvard.edu/platform-digit/submission/quirky-the-failure-of-invention-crowdsourcing , https://www.inc.com/christine-lagorio/what-happened-to-quirky.html (results)
- Kickstarter hardware rules: https://help.kickstarter.com/en-us/articles/16236428-what-are-the-rules-for-hardware-and-product-design-projects , https://www.core77.com/posts/23484/whoa-design-renderings-banned-on-kickstarter-23484 (results; kickstarter.com/rules returned 403)
- Paleofuture: https://gizmodo.com/paleofuture-joins-gizmodo-506876101 , https://www.smithsonianmag.com/history/the-paleofuture-blog-has-moved-to-gizmodo-86286466/ (results)
- Dunne & Raby, *Speculative Everything*: https://muse.jhu.edu/book/28148 , https://search.worldcat.org/oclc/865508664 (results)
- Long Now Foundation: https://longnow.org/ , https://en.wikipedia.org/wiki/Long_Now_Foundation (results)
- Exploratorium Science Snacks: https://annex.exploratorium.edu/wsw/progress_snacks/snackintro.html , https://48hills.org/2020/04/science-snack-anyone-exploratorium-goes-diy-to-help-teachers (results)
- NASA TRL: https://esto.nasa.gov/trl (opened) , https://www.nasa.gov/directorates/somd/space-communications-navigation-program/technology-readiness-levels/ (fetch failed; NASA TRL pages seen in results)

**Libraries, APIs, hosting**
- npm registry (versions and licences): https://registry.npmjs.org/astro/latest , /vite/latest , /minisearch/latest , /pagefind/latest , /fuse.js/latest , /flexsearch/latest , /dompurify/latest , /markdown-it/latest , /marked/latest , /idb/latest , /three/latest , /@google/model-viewer/latest , /roughjs/latest , /@excalidraw/excalidraw/latest , /satori/latest (all under https://registry.npmjs.org/)
- Pagefind: https://pagefind.app/
- GSAP licence: https://gsap.com/licensing/
- Astro deploy to GitHub Pages: https://docs.astro.build/en/guides/deploy/github/
- GitHub Pages limits: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- GitHub Issue Forms: https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms
- GitHub issue URL query: https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue
- giscus: https://giscus.app/
- Supabase pricing: https://supabase.com/pricing ; card question (results): https://supabase.com/docs/guides/platform/billing-faq , https://freetier.co/directory/products/supabase
- Cloudflare D1 (direct fetch blocked; results): https://developers.cloudflare.com/d1/platform/pricing/ , https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/
- Firebase pricing: https://firebase.google.com/pricing
- PocketBase: https://pocketbase.io/
- OpenAlex: https://help.openalex.org/how-to-use-the-api/rate-limits-and-authentication
- Crossref REST API: https://www.crossref.org/documentation/retrieve-metadata/rest-api/
- arXiv API terms: https://info.arxiv.org/help/api/tou.html
- Wikimedia API access policy (results): https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy , https://www.mediawiki.org/wiki/API:REST_API/Get_started
- Wikidata licensing: https://www.wikidata.org/wiki/Wikidata:Licensing
- CC BY-SA 4.0 deed: https://creativecommons.org/licenses/by-sa/4.0/

---

## 2. Competitor analysis

| Product | What it does well | What it does poorly (for our purpose) | GateCard difference |
|---|---|---|---|
| **Wikipedia: List of hypothetical technologies** | Strict inclusion rules: the tech must not exist yet, must be credibly proposed, and must be referenced if it has no article. 45 references. | It is a flat list. There is no feasibility scale, no mechanism diagrams, and no way to propose new ideas (original research is excluded). | GateCard allows *original* speculation, but makes it honest with per-claim evidence labels. |
| **Technovelgy** | A large sci-fi invention catalogue (a 2006 post cites 1,056 ideas from 314 works), cross-referenced by author, category and timeline, with links to real-world analogues. | Its unit is the *fiction quote*, not the engineering. No feasibility analysis. A reviewer found gaps (no "rocket" entry). | GateCard's unit is an *engineered concept* with an operating principle and named constraints. |
| **Atlas of the Future** | It curated optimistic real projects. | On 2026-12-24 the site showed only a pause notice. That is a warning about relying on editorial teams without a sustainable model. | Static, repo-based content cannot "go dark" in the same way, and costs nothing to keep online. |
| **Paleofuture (Gizmodo)** | Great storytelling about past futures (jetpacks, flying cars). | It is a blog. Posts are not structured data, and there is no comparison or reuse. | GateCard could add "Ancestors" links to past predictions as references. |
| **Museum of Failure** | A strong museum framing. Making failure normal teaches people. It tours physically. | Physical. It covers only finished, failed products. | GateCard is the "before" museum: ideas that have not been built yet, with honest reasons why. |
| **Instructables** | Step-by-step format with materials, tools, diagrams and comments. | The things are real, so there is no speculation layer. The quality of steps varies. | Borrow the step format for "How it would work", plus a "Path to prototype" ladder. |
| **Hackaday.io** | Project logs show progress. It has a weekly curated highlight ("Hacklet"). It claims 1M+ members. | Aimed at people actually building hardware. It feels like a social network. | GateCard is a calm museum. A card can link out to a real Hackaday/Instructables prototype once one exists. |
| **Thingiverse / Printables** | The remix is a self-declared "remixed from" link. Research found convergent and divergent remix patterns across 175k+ designs. | Attribution is mostly etiquette. Remix links sometimes fail. Licence fights (3DBenchy's ND licence led to remixes being removed, then the model went public domain). | Remix lineage is stored *in the data* (`parent` id + version), and one licence applies to all submissions (CC BY-SA 4.0), so licence conflicts cannot happen. |
| **Kickstarter** | It learned the hard way: hardware projects must show working prototypes, and photorealistic renders are not allowed. Technical drawings, CAD and sketches are allowed. | Concepts that look finished misled backers. | This is GateCard's core rule too: **no photorealistic renders presented as real**. Diagrams and exploded views use a deliberately "drawn" style. |
| **Quirky** | Community idea submission, voting and royalties. | Bankrupt in 2015. Analyses say it carried all the manufacturing risk and that "voters are not the customers". | No voting, no manufacturing, no promises. Ideas are free (CC BY-SA). |
| **Dunne & Raby (speculative design)** | "What if" questions used to provoke debate, not to predict. | Academic. Few structured artefacts are online. | GateCard makes "what if" concrete *and* checks it against physics. |
| **Long Now / Long Bets** | Accountable predictions and long-term thinking. | Predictions, not inventions. | Possible future idea: dated "feasibility bets" on gates (not in MVP). |
| **Ciechanowski explainers** | The best-in-class interactive mechanism explainers (Mechanical Watch: 100+ interactive images). | Each one is a large handcrafted essay and does not scale. | Learn from his *clarity* (labelled parts, one idea per figure), not his scale: hand-made SVG, few interactions. |
| **Exploratorium Science Snacks** | Cheap, classroom-ready, teacher-designed activities. | Covers real science only. | A "Classroom" angle: each card's physics check can be taught. |

**Gap GateCard fills:** nobody combines (a) original speculative inventions, (b) a structured engineering identity, (c) honest, per-claim feasibility, and (d) remix lineage, all in a calm museum presentation.

---

## 3. Critique of the concept

1. **Vague value proposition.** "Museum + playground + social" is three products. A visitor needs one sentence: *"See exactly why an invention can or cannot exist yet, and build on it."* Feasibility is the product. The gallery is how it is presented.
2. **"Feasibility assessment" is the hardest and most valuable part, and it is under-specified.** A single label for the whole invention hides reasoning. It needs per-claim evidence and named constraints (see Gates, section 6).
3. **Social features conflict with honesty and the no-account rule.** Follows, comments and likes without a backend are either fake or local-only. An empty social UI looks dead, and a seeded one is dishonest. **Do not ship visible social counters.**
4. **Retention problem.** Museums are visited, not habitually used. Return triggers must be *new curated content* and *your own work* (drafts, remixes), not notifications.
5. **Content quality risk.** Open submission attracts perpetual-motion machines, pseudoscience, hidden ads and dangerous "how-to" content (weapons, bio). Maintainer review is mandatory. The "violates known constraints" class must be a respectable, *educational* category, so honest rejection becomes content, not a fight.
6. **Moderation capacity.** One maintainer cannot review a flood. The pipeline has to be slow and curated by design ("accepted to the collection"), not instant publishing.
7. **Images are a risk.** Untrusted SVG can carry script. Photoreal AI images can pass fiction off as fact. Restrict formats and styles.
8. **Monetisation.** Ads would wreck the museum feel. Realistic options: printed card decks and posters, teacher packs and workshops, clearly labelled sponsored briefs ("Ideas worth prototyping, brief by X"), donations. Note that GitHub Pages "is not intended for… commercial" businesses or SaaS. If GateCard becomes commercial, move the host.

**User groups, ranked by fit:** (1) teachers and students (STEM and design, using physics checks and gates as lessons); (2) sci-fi writers and worldbuilders (plausibility checks); (3) designers and speculative-design students; (4) makers looking for "ideas worth prototyping"; (5) engineers as reviewers and critics (a credibility source, not a volume source).

---

## 4. Refined product thesis

**GateCard is a museum of inventions that don't exist yet, where every exhibit shows the gates it must pass to become real.** Each GateCard is a citable, remixable, printable identity page. Its feasibility is broken into gates (Physics, Materials, Energy, Safety, Cost, Ethics). Each gate is Open, Ajar, Closed or Unassessed, backed by an evidence ledger in which every claim is either referenced or labelled an *unverified hypothesis*. The experience is calm and editorial. Your own drafts and remixes live in your browser. Getting into the public museum takes a curated review.

**Why the name works:** the "Gates" are the constraints. The "Card" is the shareable identity.

---

## 5. Target users and primary use cases

| User | Primary use case | Success looks like |
|---|---|---|
| Curious visitor | Browse a themed collection, open a card, understand why it is or isn't possible | Reads gates and diagram, then shares the link |
| Teacher / student | Use a card's physics check and gates as a lesson; students draft their own GateCard | Prints a card; students export JSON drafts to hand in |
| Sci-fi writer | Check plausibility; remix a card for a story world | Saves to a collection; remixes with attribution |
| Designer / maker | Find "Ideas worth prototyping" with a TRL ladder | Follows the "Path to prototype" and links a real build |
| Engineer / reviewer | Challenge a claim | Opens a "claim correction" issue with a reference |

---

## 6. Improvements

### Proposed
1. **The Gates** (core metaphor): six gates, Physics, Materials, Energy, Safety, Cost/Manufacturability, Ethics/Society. Each has a state (Open / Ajar / Closed / Unassessed), a one-line reason, and linked evidence.
2. **Evidence ledger**: each factual claim has an id, a status (`referenced` | `unverified-hypothesis`), a confidence (`low|medium|high`) and references. Gates cite claim ids.
3. **Feasibility class derived from the gates**, not hand-picked: any Physics gate *Closed* means "Violates known constraints". All gates Open means "Established science". Any Ajar means "Plausible, unproven engineering". Otherwise "Speculative". Deterministic and transparent.
4. **Physics check calculators**: deterministic, back-of-envelope, formula shown (e.g. energy = power × time; battery mass = energy ÷ specific energy). Every input constant must carry a reference.
5. **Path to prototype ladder** using NASA TRL definitions (TRL 1 "Basic principles observed and reported" through TRL 9 "Actual system flight proven through successful mission operations", per NASA ESTO), applied *per component*, plus "smallest testable experiment".
6. **Remix lineage**: a parent/child list, with tree visualisation later.
7. **Printable card**: an A6/A4 print stylesheet and a downloadable SVG card.
8. **CC BY-SA 4.0 "steal this idea"** licence for all submissions and editorial content.
9. **Weekly challenge prompts.**
10. *(own)* **"Real-world relatives"**: links to existing prototypes, papers or past predictions (Paleofuture, Technovelgy-style "ancestors").
11. *(own)* **RSS/Atom feeds** per collection and per creator: an honest, no-account way to "follow".
12. *(own)* **"Closed-gate hall"**: a respectable collection explaining *why* famous impossibilities fail (perpetual motion etc.). This turns rejection into education.
13. *(own)* **Claim-correction issue form**: a structured way for experts to challenge one claim.

### Chosen (MVP)
1 Gates, 2 Evidence ledger, 3 Derived class, 5 TRL ladder (simple), 6 Remix lineage (list), 7 Printable card (print CSS), 8 CC BY-SA, 10 Real-world relatives, 11 RSS feeds, 13 Claim-correction form. Plus **4 Physics check, limited to one generic "energy budget" calculator** whose inputs come from the card's referenced claims.

### Rejected or deferred, with reasons
- **9 Weekly challenge prompts**: rejected for MVP. A weekly cadence needs an editor forever, and a missed week signals a dead site. Replaced by static "Open briefs" per collection that carry no date.
- **Remix tree visualisation**: deferred. With few remixes a tree is empty theatre. A list is honest. Add it when any card has 5 or more descendants.
- **12 Closed-gate hall as a separate area**: merged into the existing "Useful impossibilities" collection rather than adding a seventh collection.
- **Rich calculator library**: deferred. Each calculator needs referenced constants and review. Ship one well.
- **Likes / upvotes / view counts**: rejected. Fake-metric risk, social-network feel, and Quirky's lesson that voters are not customers.
- **AI-generated feasibility or descriptions**: rejected. The core must work without AI or paid APIs, and AI output is a source of unreferenced claims.
- **3D models (three.js / model-viewer)**: rejected for MVP. Heavy, costly to author well, and they invite "looks real" misreadings that Kickstarter-style rules warn against.

---

## 7. Selected libraries, data and services (versions = npm `latest` on 2026-12-24)

| Need | Choice | Version | Licence | Why |
|---|---|---|---|---|
| Framework / SSG | **`astro`** (static output, no UI framework; small vanilla TS "islands") | 7.5.3 | MIT | Build-time Markdown/JSON content with schema validation. Zero JS by default, so museum pages are fast and readable with JS off. An official GitHub Pages workflow exists (`withastro/action@v6`, `actions/deploy-pages@v5`). |
| Build tool | `vite` (bundled by Astro; do not add separately) | 8.4.6 | MIT | Comes with Astro. |
| Search | **`minisearch`** | 7.3.0 | MIT | One in-browser index that can hold *both* curated cards (a JSON index built at build time) *and* the user's local IndexedDB drafts. Fuzzy and prefix search, field boosting, filters for gate and class facets. |
| Local storage | **`idb`** | 8.0.4 | ISC | A small promise wrapper over IndexedDB for drafts, collections and remixes. |
| Markdown (build + client) | **`markdown-it`** with `html: false` | 15.2.1 | MIT | With raw HTML off by default, safe-by-configuration for untrusted text. Has a plugin ecosystem. |
| Sanitiser | **`dompurify`** | 3.5.2 | MPL-2.0 OR Apache-2.0 | Defence in depth after Markdown rendering, and for any imported SVG. |
| Diagrams | **Hand-authored SVG** (inline, labelled, `<title>`/`<desc>` for accessibility) | none | none | Purposeful, consistent "technical drawing" style. Matches Kickstarter's line: drawings yes, photoreal no. |
| Hand-drawn accent (optional) | `roughjs` | 4.6.6 | MIT | Optional sketch style for "Speculative" visual coding. Check maintenance before adopting. |
| Motion | **CSS transitions + Web Animations API**; respect `prefers-reduced-motion` | none | none | No dependency, enough for purposeful museum motion (exploded-view steps, gate opening). |
| References lookup (maintainer tool, build time) | OpenAlex (no key: 10 req/s, $0.10/day shared budget, CC0 data); Crossref REST (no sign-up, add `mailto` for the polite pool); arXiv API (1 request per 3 s, CC0 metadata); Wikipedia REST / Wikidata (CC0 structured data; set `Api-User-Agent`) | none | see Licensing | Used **only in an optional maintainer script** to fill in citation metadata. The public site makes no live API calls, so there is no runtime dependency, rate-limit risk or CORS issue. |
| Hosting | **GitHub Pages** via Actions | none | none | Free, 1 GB site limit, 100 GB/month soft bandwidth. Git history doubles as version history. |
| Public submissions | **GitHub Issue Forms** (`.github/ISSUE_TEMPLATE/*.yml`) with `input`, `textarea`, `dropdown`, `checkboxes`, `upload` | none | none | Free, structured, attributed to a GitHub user, moderated by the maintainer. Prefill is possible with the URL query `?template=…&title=…`. |
| Comments (optional, off by default) | **giscus** (GitHub Discussions) | none | none | Free, "no tracking, no ads". Commenters need a GitHub account. Off until the owner enables it. |
| Feeds | Astro's RSS (`@astrojs/rss`) | check at install | MIT (Astro) | Honest "follow". *Version not verified in this research; pin at install time.* |

---

## 8. Rejected options and reasons

| Option | Reason |
|---|---|
| Vanilla + Vite only | Works, but you would re-create content collections, schema validation, routing and RSS by hand. Astro gives these with static output. |
| SvelteKit / Next.js static export | More runtime JS and complexity for a mostly-reading site. Next's static export loses server features anyway. |
| Pagefind 1.6.0 (MIT) | Excellent for large static sites (chunked index; ~100–300 kB for 10k pages). But it indexes **built HTML only**, so it cannot search the user's IndexedDB drafts, and it adds a post-build step. Revisit above ~1,000 cards. |
| Fuse.js 7.5.0 (Apache-2.0) | Fuzzy-only, and it scans linearly. MiniSearch gives a real inverted index plus fuzzy search. |
| FlexSearch 0.8.212 (Apache-2.0) | Fast, but its API has changed across 0.x versions. MiniSearch is simpler and well documented. |
| marked 18.4.4 (MIT) | Fine, but it passes HTML through by default. markdown-it's `html:false` is a safer default for untrusted input. |
| GSAP (free "Standard No Charge" licence since 2025, owned by Webflow) | Free for commercial use, but it is a proprietary licence with a prohibited-use clause about tools that compete with Webflow's visual animation builders, and Webflow may terminate it. Not needed for the motion planned. |
| three.js 0.188.0 / @google/model-viewer 4.4.0 | See section 6: weight, authoring cost and the realism risk. |
| Excalidraw embed 0.18.1 (MIT) | Requires React (peer dependency) and is heavy. Useful as an *offline authoring* tool for diagrams, not as a runtime dependency. |
| satori 0.67.1 (MPL-2.0) for per-card OG images | Deferred. It needs a PNG rasteriser step and fonts. MVP uses one hand-made OG image per collection plus per-card title and description meta. |
| Supabase free | 500 MB DB and 50k MAU, but **free projects pause after 1 week of inactivity** and only 2 active projects are allowed. Whether a card is required is unclear (sources conflict). It needs an owner account, so it can only be optional. |
| Cloudflare D1 + Workers | Generous free tier (5M rows read/day, 100k written/day, 5 GB total, 500 MB per DB). Since 2026-09-01, queries fail when you go over the daily limits. Needs a Cloudflare account. **This is the preferred *optional* future backend** because it does not pause. |
| Firebase Spark | No card needed. Firestore has 50k reads and 20k writes per day. But **Cloud Storage is not available on Spark** (it needs Blaze, pay-as-you-go), so it cannot host images. |
| PocketBase v0.43.3 | Good single-file backend, but it is pre-1.0 and **needs a server you host yourself**, so it is not free or account-free. |
| Live client-side calls to Wikipedia/OpenAlex | Shared per-network daily budgets (OpenAlex) and header and CORS quirks (Wikimedia `Api-User-Agent` preflight). Resolve references at build time instead. |

---

## 9. Licensing and terms risks

- **Content licence:** use CC BY-SA 4.0 for editorial and submitted cards. It allows commercial use but requires attribution, a link to the licence, an indication of changes, and ShareAlike, with no added restrictions. Submitters must tick "I license this under CC BY-SA 4.0 and I have the right to". **Consequence:** GateCard can never make submissions exclusive. A future printed deck must also be BY-SA for those cards (or use only editorial content released under separate terms).
- **Images in submissions:** these are often third-party. Require own work, or CC-compatible work with source. Reject anything else.
- **Reference metadata:** OpenAlex data is CC0. Crossref metadata is mostly not copyrightable, but *abstracts may be*, so never copy abstracts. arXiv metadata is CC0 but e-prints stay copyrighted (link, don't copy), and you must not imply arXiv endorsement. Wikidata structured data is CC0. **Wikipedia text is CC BY-SA**, so quote sparingly and attribute.
- **GitHub Pages:** not for commercial SaaS or e-commerce, and not for sensitive transactions.
- **GitHub Issue Forms:** documented as "public preview and subject to change". Keep a plain Markdown issue template as a fallback.
- **GSAP:** avoided (see above). **DOMPurify:** dual MPL-2.0/Apache-2.0, so choose Apache-2.0. **satori:** MPL-2.0 (file-level copyleft) if adopted later.
- **NASA TRL text:** a US government work. Quote the definitions with attribution to NASA ESTO.
- **Branding:** do not imitate the layouts or branding of any competitor listed.

---

## 10. Architecture decision

**Verdict on the tentative architecture: mostly right. Keep static-first + git-as-database + local-first. Change four things:**
1. **Use Astro** rather than plain Vite, for content collections, a schema that *fails the build* when a claim lacks a reference or label, and RSS.
2. **Be honest about "submit".** It means *"propose to the curators"*, not publish. Submitting needs the **submitter's** GitHub account, not the owner's. The no-account path is "Export GateCard file", which a user can email or hand to a teacher.
3. **Follows become RSS feeds plus local "watch" lists.** Comments become optional giscus, disabled by default, and the UI must not render empty comment boxes. Corrections go through a structured issue form.
4. **URL sharing**: share curated cards by permalink. Share *local drafts* as a downloadable `.gatecard.json` file, plus an optional URL-fragment link (`#card=` compressed with the browser's built-in `CompressionStream` where available; text only, size-capped, no images). Fragments are never sent to the server.

```
repo/
  src/content/inventions/<slug>/index.md     # prose (markdown-it, html:false)
  src/content/inventions/<slug>/card.json    # gates, claims, refs, TRL, lineage, versions[]
  src/content/inventions/<slug>/*.svg        # hand-authored diagrams (reviewed)
  src/content/collections/*.json             # editorial themed collections
  src/content.config.ts                      # schema: build fails on invalid card
  scripts/refs-fetch.mjs                     # optional maintainer tool: OpenAlex/Crossref/arXiv metadata
  .github/ISSUE_TEMPLATE/submit-invention.yml | remix.yml | claim-correction.yml | report.yml
  .github/workflows/deploy.yml               # withastro/action@v6 -> actions/deploy-pages@v5
```

**Data model (card.json, key fields):** `id, slug, title, version, status: "editorial-demo"|"community-accepted", authors[], license:"CC-BY-SA-4.0", problem, users[], principle, components[], steps[], diagrams[], claims[{id,text,status,confidence,refs[]}], gates{physics|materials|energy|safety|cost|ethics:{state,reason,claimIds[]}}, derivedClass (computed), trl[{component,level,note,refs}], energyBudget?, limitations[], relatives[], lineage{parent?:{id,version}, children[]}, versions[{version,date,summary}]`.

**How each feature works:**

| Feature | No-account behaviour (default) | With accounts (optional) |
|---|---|---|
| Browse / search catalogue | Static pages + MiniSearch index | same |
| Collections (mine) | IndexedDB; export/import JSON | later: D1 sync |
| Drafts / my submissions | IndexedDB; schema-validated editor; export `.gatecard.json` | same |
| Remix | "Remix" copies the card into a local draft with `lineage.parent={id,version}`; attribution is shown and locked | Submitting a remix: issue form with a "remix-of" field |
| Public submission | Export file, or "Propose on GitHub" (opens a prefilled Issue Form; **submitter** needs a GitHub account). Maintainer converts it to a PR, and git records the version. | same |
| Version history | `versions[]` in card + git log | same |
| Follow creators | Per-creator and per-collection RSS; local "watching" list | later: D1 follows |
| Comments | Off. "Suggest a correction" issue link instead. | giscus (GitHub account), enabled by the owner |
| Report / moderation | `report.yml` issue form; maintainer removes content via PR | same |
| Share | Permalink; downloadable file; fragment link for small drafts; print card | same |

**Security (user content is untrusted):** markdown-it `html:false` then DOMPurify. Imported JSON is validated against the same schema (size cap, e.g. 256 KB; unknown fields dropped). Local images: PNG/JPEG/WebP only, size-capped, shown via `<img>` from object URLs. Untrusted SVG is never inlined: it is either rejected or sanitised with DOMPurify's SVG profile and shown in `<img>` only. Strict CSP meta (`script-src 'self'`). Links get `rel="noopener noreferrer nofollow"`. Rate limiting and spam control come from GitHub's own limits plus maintainer review, and nothing is published automatically. Dangerous categories (weapons, pathogen work, ways to evade safety systems) are declined by policy in the issue form.

**Owner setup (needs the owner's own account; the builder cannot do it):** (1) create a GitHub repo and push; (2) Settings → Pages → Source: GitHub Actions; (3) set `site`/`base` in `astro.config.mjs`; (4) set the repo slug in `src/config.ts` (`SUBMIT_REPO`). If it is empty, the "Propose on GitHub" button is hidden and only Export shows. (5) Optional: enable Discussions, install the giscus app, and paste its ids into `src/config.ts` (`GISCUS`; empty = off). (6) Optional later: Cloudflare account → D1 database → Worker, following the README steps.

---

## 11. MVP scope

1. Astro static site deployed to GitHub Pages; works with JS disabled for all curated pages.
2. A distinctive museum identity: a type pairing, a palette, a gate iconography, motion with a reduced-motion fallback.
3. **8–12 editorial demo GateCards**, each clearly badged "Editorial demo", spread across the 6 themed collections, with at least one "Closed gate" example.
4. A GateCard page with all sections: problem, users, principle, components, step diagrams (hand SVG), **six gates**, **evidence ledger**, derived class, TRL ladder, one energy budget check where relevant, limitations, real-world relatives, references, licence and attribution, version history, lineage.
5. Catalogue: MiniSearch search plus filters (collection, class, gate state, tags).
6. Local: create/edit draft (form editor + Markdown preview), remix, collections, export/import `.gatecard.json`, fragment share for small drafts.
7. Issue Forms: submit, remix, claim-correction, report. Plus a contributor guide and content policy.
8. RSS feeds (all, per collection, per creator).
9. Print stylesheet for cards.
10. About / Method page explaining gates, classes, TRL (cited), and the no-fake-activity pledge.

## 12. Non-goals (MVP)

Accounts and login; server database; instant public publishing; likes, votes, counts, leaderboards; AI generation of any kind; paid APIs; 3D models; per-card generated OG images; remix tree visualisation; weekly challenges; marketplace, crowdfunding, IP or patent claims; native apps; live third-party API calls from the browser.

---

## 13. Measurable acceptance criteria

1. **Honesty enforced by build:** `astro build` fails if any claim has neither `refs.length ≥ 1` nor `status:"unverified-hypothesis"` with a confidence, if any gate cites a missing claim id, or if `derivedClass` disagrees with the gate rule. CI shows this with a deliberately broken fixture.
2. **No fake activity:** the rendered HTML contains no follower, like, view or comment counts. Every editorial card shows the "Editorial demo" badge (checked by a test over built HTML).
3. **Works without JS:** with JavaScript disabled, home, collections and every card page render full content and diagrams.
4. **No third-party requests by default:** a fresh load of any page makes zero requests to other origins (giscus off) when checked in DevTools / Playwright.
5. **Search:** a query returns ranked results in < 50 ms for an index of 500 synthetic cards on a mid-range laptop. A typo with one edit still finds the card.
6. **Performance:** the card page ships ≤ 60 KB of gzipped JS (excluding search, which loads lazily). Lighthouse Performance and Accessibility ≥ 90 on mobile.
7. **Accessibility:** WCAG 2.2 AA contrast; every diagram has `<title>`/`<desc>` and a text equivalent; full keyboard navigation; `prefers-reduced-motion` disables non-essential motion.
8. **Security:** importing a test corpus of XSS payloads (script tags, `javascript:` links, SVG `onload`, oversized files, malformed JSON) causes no script execution and shows a clear validation error. The CSP is present on all pages.
9. **Local-first:** create draft → remix a curated card → add both to a collection → export → clear site data → import, and everything is restored with lineage intact.
10. **Submission path:** with `SUBMIT_REPO` set, "Propose on GitHub" opens the issue form with title and fields prefilled. With it empty, the button is absent and Export works.
11. **Licence:** every card page shows CC BY-SA 4.0, the author(s), and for remixes the parent title, version and link.
12. **Deploy:** a push to `main` deploys to GitHub Pages via `withastro/action@v6` with no secrets or paid services.

---

## 14. Changes after the research (owner updates, 2026-12-24)

These supersede the matching parts above. Each was requested by the owner during the build.

1. **Real multi-user backend (optional).** Supabase (Postgres, Auth, Storage) sits behind a data-provider interface (`src/lib/providers/`). It uses email magic links and GitHub OAuth. Every table and the bucket are prefixed `gc_` / `gc-media`, because the project is shared with other apps. RLS is on every table, and only moderators (`gc_admins`) can publish. When the env vars are missing or the tables do not exist, the app falls back to IndexedDB plus GitHub Issue Forms. This replaces "no accounts" (section 12) and the D1 recommendation. Comments are built on Supabase instead of giscus, so giscus is dropped.
2. **Live external data.** OpenAlex and the Wikipedia REST API are queried in the browser on each card's "Live research and relatives" panel. Both send `Access-Control-Allow-Origin: *` (checked 2026-12-24). OpenAlex meters usage per IP, about $0.10 a day without a key, at about $0.001 per search. Requests start only when the panel scrolls into view, results are cached for the session, and the panel is labelled as unreviewed external data. **Acceptance criterion 4 changes:** a fresh page load still makes zero third-party requests (the e2e test checks every page without scrolling). Third-party requests happen only once the visitor reaches that panel, or when cloud or AI features are configured.
3. **React islands** for the studio, diagrams, calculators, the sandbox and collections. Museum pages stay server-rendered and readable without JavaScript.
4. **Per-card art direction** (`art`: palette, pattern, hero illustration, one of six layouts), validated as hex colours by the build.
5. **Optional AI** through a Supabase Edge Function (`gatecard-ai`, see `docs/AI_GATEWAY.md`). This reverses the "no AI" rejection in section 6 for optional helpers only. The core still works with no key. AI output is always labelled, never becomes evidence, and can enter the ledger only as an unverified hypothesis.
6. **Derivation rule refinement.** The section 6 rule read "any Ajar → plausible". The implemented order puts "any non-physics gate closed, or any gate unassessed → Speculative" *before* "any ajar → Engineering extrapolation". This way a card whose materials do not exist is never called engineering extrapolation. The four labels follow the brief: Established science, Engineering extrapolation, Speculative, Violates known constraints.

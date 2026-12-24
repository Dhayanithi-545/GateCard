# GateCard build log

GateCard: "The Internet of Things That Don't Exist". A museum and engineering playground for inventions that don't exist yet. Every invention gets a shareable GateCard.

## 2026-12-24
- Repo was empty on GitHub. Cloned to `projects/GateCard` and set up the `main` branch.
- Research done: see `RESEARCH_AND_PRODUCT_DECISIONS.md`.
- Key decisions from research:
  - Static-first site built with Astro, so every card is checked against a schema at build time.
  - Six "gates" per invention: Physics, Materials, Energy, Safety, Cost, Ethics. The feasibility label is worked out from the gates and never picked by hand.
  - User drafts, remixes and collections live in the browser and can be exported and imported.
  - Public submissions go through GitHub Issue Forms with curator review.
  - No fake community activity. Editorial demo cards are labelled.

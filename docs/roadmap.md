# Mealz roadmap

**Last updated:** 2026-12-08

This roadmap records recent releases and later product directions. Release
numbers are proposed sequencing, not deployment promises.

## Current baseline

The production baseline is v0.23.1. It includes household accounts, week-first
planning, AI-generated meals and recipes, transactional week saves with conflict
detection, bounded generation, editable consolidated grocery lists, weekly
sundry purchase intent, and shopping-habit grocery rules.

## Recent releases

### v0.23.1 — grocery list cleanup (deployed 2026-12-08)

The grocery list now follows how the household shops rather than the recipe
engine's wording: water, salt and pepper stay on recipes, staples live in
Sundries, variants and synonyms merge, and amounts roll up into store packages.
See [grocery list rules](grocery-list-rules.md).

### v0.23.0 — reliable week planning (deployed 2026-12-08)

Households can build or rebuild a week without losing their saved plan or
silently overwriting another member's changes. Saves are transactional with
revision conflicts and safe retries; generation is bounded to a 50-second
budget. See the [release plan](release-v0.23.0-plan.md) and
[handoff](release-v0.23.0-handoff.md).

### v0.22.0 — grocery sundries (deployed 2026-09-25)

Added the collapsible Sundries section with weekly purchase intent. See the
[sundries plan](sundries-section-plan.md).

## Proposed next release

### v0.24.0 — a week of recipes that shop well together (release candidate)

Outcome: recipes in a week agree on ingredient forms before the grocery list
has to reconcile them.

- Today each recipe is generated in its own parallel request with no knowledge
  of the week's other recipes, so one dinner asks for reduced-fat coconut milk
  and another for full-fat.
- Give every recipe request the same household "how we shop" guide: one plain
  store name per ingredient, no "or" choices or commas, store package units,
  and the household's standing picks (full-fat coconut milk, soy sauce over
  tamari).
- Keep the grocery rules as the safety net, and read the guide from the same
  preference list so one edit changes both.
- Measure: rerun the saved-week audit and count rows the rules had to merge.
- Built 2026-12-14 (Mike approved): `api/_lib/shopping-guide.ts` adds the guide and the week's other dinners to every recipe prompt, and the guide to swaps. The guide is a fixed text that mirrors `PACKAGES` in `shopping-logic.js` rather than being generated from it; reading both from one list is still open.

## React + TypeScript rebuild investigation

A separate frontend rebuild is being investigated to support learning React,
improve mobile UX and loading, and consider offline household shopping while
preserving current features and infrastructure. Production remains on the existing
app until a working replacement and transition plan are accepted.

See the [living rebuild plan](react-typescript-rebuild-plan.md) for confirmed
requirements, source findings, feature parity, decision options with pros/cons,
validation, and the session log. Update that plan after each substantive rebuild
turn. Vite + React + TypeScript, a frontend directory in this repo, and offline reads
plus queued shopping state are accepted. The rebuild branch now includes password sign-in/read adapters, offline downloads,
sample shopping persistence, and a tested queue core. Hosted acceptance and live
queue replay remain pending; a preview-only branch hosts the React build.
No release date is promised.

## Later opportunities

These items are intentionally unsequenced:

- **Household shopping preferences:** let a household edit its Sundries
  catalog, standing picks and store packages, and learn from renamed grocery
  rows.
- **Grocery amounts by weight vs volume:** merge rows such as feta in ounces
  and cups that still appear twice.
- **Admin dashboard:** owner-only operational visibility into signups, account
  status, debugging, AI delivery, and support diagnostics.
- **Operational hardening:** continue improving data integrity, deployment
  safety, retry behavior, observability, AI safety, client-state boundaries,
  and release hygiene as specific needs are identified.

## Roadmap rules

- Keep releases bounded around one user-visible outcome.
- Do not mix unrelated refactors into product releases.
- Preserve household RLS, authenticated data access, week identity, and recipe
  wording.
- Require migration, unit/database, browser, CI, and Vercel validation when the
  affected layer applies.
- Update this document when a planned item ships, changes scope, or is deferred.

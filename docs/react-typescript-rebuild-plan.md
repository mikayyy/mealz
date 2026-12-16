# Mealz React + TypeScript rebuild — living plan

Last updated: 2026-12-08 (America/New_York)
Status: D1–D4, D6 and D9 accepted; connected grocery writes are live in the preview build. The legacy app moved from v0.22.0 to v0.23.5 while this branch waited (Dec 2026 review, steps 1–6). This branch now merges main, and the December carry-overs and two new decisions (D8, D9) are recorded below. Live writes, queue replay and hosted acceptance remain pending.
Owner: Mike Munoz. Implementation collaborators: Codex (Oct 2026), Claude (Dec 2026).
Implementation: [draft PR #23](https://github.com/mikayyy/mealz/pull/23), branch feat/react-frontend-foundation.

## Working agreement

This is the authoritative working plan for the rebuild. Read the current version at the start of subsequent Mealz rebuild turns. Update it before each substantive response about the rebuild, including findings, decisions, completed work, validation, open questions, and the next step. For a short clarification, a brief session-log entry is enough. If an update fails, say so; never imply it was saved.

Present meaningful decision points with at least two viable options, their pros and cons, a recommendation, and a status. Distinguish Mike's confirmed decisions from provisional recommendations. Do not silently turn proposals into requirements. Keep explanations accessible and connect React concepts to actual Mealz features.

Mike wants active participation, with small reviewable increments and opportunities to learn. Routine implementation details can proceed within agreed scope; product, architecture, and data-behavior choices should be surfaced. This agreement applies to Mealz rebuild work, not unrelated conversations.

## Confirmed goals and constraints

- Personal project for Mike and friends/family; no current commercial objective.
- Primary motivations: learn React and improve the interface. Reliability, loading time, and ongoing maintainability also matter.
- Preserve the current product closely, with deliberate improvements and continued evolution after the rebuild.
- Preserve recipes, meal plans, groceries, accounts, household sharing, and remembered-device quick login.
- Retain existing infrastructure as much as practical: GitHub, Vercel, Supabase, and existing server-side AI integrations.
- Primarily phone use; household members coordinate through shared data.
- Consider poor connectivity and no connectivity from the start.
- Build a separate version and transition only when ready.
- Identify small UX wins while protecting feature parity.
- Maintain this plan and show options with pros and cons at decision points.

## Evidence and current baseline

Reviewed source on the default branch on 2026-10-19. These are source findings, not a live production audit. README/package report v0.22.0; deployment health has not been independently verified this session.

| Finding | Evidence | Implication |
| --- | --- | --- |
| Backend routes are already TypeScript | api/plan.ts, api/_lib/auth.ts; migration-baseline Phase 2 notes | Rebuild scope can focus on the browser; TypeScript does not itself imply strict typing |
| Browser uses classic ordered scripts and globals | index.html; app.js; weeks.js; grocery-order.js | Replace browser composition with explicit modules/components rather than translating wrappers line by line |
| Important browser files defer checks | @ts-nocheck headers; tsconfig described in prior review | Use a separate strict frontend configuration; do not force backend strictness into the first milestone |
| Startup waits for several stages | auth-client.js init; account-client.js start; app.js boot | Measure authentication/config, membership, profile, active-plan, prepared-ideas, and dashboard requests separately |
| boot awaits profile, active plan, prepared ideas, then dashboard | app.js boot; weeks.js plan override | Candidate opportunity: render essential week data sooner and defer unrelated requests; measure before changing |
| Startup resets in-memory state | account-client.js start | Writing local storage is not proof of a working offline reload path; design and verify cache hydration explicitly |
| Grocery check-off and sundry intent roll back on request failure | grocery-order.js toggle and setNeeded | Current optimistic UI is not a durable offline outbox |
| Pure domain logic is shared with server/tests | shared-logic.js, shopping-logic.js, api/plan.ts import | Preserve behavior and tests; adapt packaging deliberately |
| Existing browser tests read source files directly | tests/browser/accounts.test.js and groceries.test.js | New React tests must exercise built/served output; legacy tests should continue while legacy app remains |
| CI already includes release, migration, type, runtime, unit, and browser gates | .github/workflows/test.yml | Add frontend checks without silently replacing current coverage |
| Saved-plan replacement can replace grocery row identities | api/plan.ts savePlan; docs/architecture.md | Offline operations targeting an old plan/item must not be blindly replayed |
| Plan replacement is documented as nontransactional | docs/architecture.md | Track as existing backend debt; React will not resolve it |

Existing architecture notes sometimes retain .js backend paths even though backend source is now .ts. Resolve discrepancies against current source rather than treating historical notes as current inventory.

### Feature parity checklist

- [ ] Password sign-in, signup/confirmation, password recovery/change, sign-out. *(Built 2026-12-16: create account, reset by email, the email link opens a new-password screen, change password on the Household screen. Email links still need the React preview origin in the preview Supabase redirect list before a hosted check.)*
- [ ] Remembered accounts, trusted-device PIN setup/unlock/update/revoke; sensitive-action reauthentication. *(Built 2026-12-16: shares the current app's `mealz:quick-login:v1` storage, so a phone that already has quick login keeps it; a PIN session asks for the password before a password change.)*
- [ ] Household create/join, owner invitation rotation, member/owner controls. *(Built 2026-12-14: setup screen for an account with no household; Household screen with the owner's new-code button. Member removal is not in either app.)*
- [ ] Shared profile: household size, dietary preferences, equipment; conflict warnings. *(Built 2026-12-14 at `/profile`; use-up conflict warning on the plan screen.)*
- [ ] Monday–Sunday week dashboard, current/next/past week access, explicit week_start.
- [ ] Session draft capture across profile/planning navigation. *(Planning part built 2026-12-14: the draft, ideas, picks, and unsaved recipes survive a reload. Profile part waits for the profile screen.)*
- [ ] Prepared ideas, generated ideas, selection counts, refresh, recipe expansion. *(Built 2026-12-14 at `/plan/:weekStart`; mocked browser tests pass; hosted check with real AI pending.)*
- [ ] Saved meals, recipe wording/quantities/instructions, kid options, recipe checkboxes.
- [ ] Meal swapping, cancellation behavior, make-again feedback. *(Built 2026-12-14: swap at `/weeks/:weekStart/swap/:mealId`, make-again toggle on Meals; mocked browser tests pass; hosted check pending.)*
- [ ] Consolidated groceries; add/edit/delete/check-off; preserved manual changes and deletion choices.
- [ ] Sundries disclosure, week-specific purchase intent, checked state.
- [ ] Loading, empty, error, retry, expired-session, and account-switch behavior.
- [ ] Mobile navigation, focus, keyboard access, reduced motion, and scroll behavior.
- [ ] Profile food rules: never use, avoid when you can, where you shop (v0.23.5). *(Built 2026-12-14.)*
- [ ] Plan the current week when it is empty *(built 2026-12-14: plan card on the weeks screen)*; Undo a grocery delete for 5 seconds (v0.23.3).
- [ ] Account menu with confirmed sign-out; week bar with meals | groceries switch; pinned grocery count bar (v0.23.4).
- [ ] Quick-login lockout: a `forget: true` answer drops the remembered account and shows sign-in (v0.23.5). *(Built 2026-12-16; mocked browser test.)*
- [ ] Works under the production CSP in `vercel.json` (v0.23.5).
- [ ] New offline behavior as separately agreed below.

Unchecked means not verified in the rebuild; it does not mean missing from the current app.

## December 2026 review carry-overs

Source: [Mealz code and UI/UX review, Dec 2026](https://claude.ai/artifact/CnqKwdGYN2DoRoNPUEyrpX), steps 1–6 shipped as v0.23.2–v0.23.5 on 2026-12-08. Step 7 of that work order is "fold the rest into the rebuild"; this section is that fold. It updates several assumptions recorded in October.

### What changed under the rebuild

| Change in the legacy app or backend | Release | What it means here |
| --- | --- | --- |
| Transactional week saves: `mealz_save_week`, `weekly_plans.revision`, save receipts, one active week per household | v0.23.0 | The "pending migration" in the 2026-10-20 log is done. React writes adopt this contract: whole-week saves send `expectedRevision` and a request key; a 409 means reload. |
| Item-level grocery and feedback changes no longer check the week revision (`20261208150000_item_level_grocery_mutations.sql`) | v0.23.2 | Check-offs and sundry intent are per-item and last-write-wins on the server. The offline queue can replay absolute states without a revision. See D9. |
| Preview deployments use their own Supabase project (`mealz-v0230-preview`, 3 synthetic users) for every branch | step 4 | D4's "synthetic households on the existing backend" is superseded: previews, this branch included, can no longer reach production data. The Auth Admin provisioning blocker no longer applies; seed the preview project directly. Free plan: it pauses when idle and must be restored before hosted tests. |
| Back/Forward stay in the app; 16px inputs; one header renderer; keepalive Undo deletes; "plan this week" | v0.23.3 | Already true here by design (HashRouter, `WeekLayout`). Parity checklist gains "plan the current week" and "Undo delete". |
| Slim top bar with account menu, week bar with a meals \| groceries switch, pinned grocery count bar, plural counts, day-aware dashboard order | v0.23.4 | Use this as the visual baseline for D5 option A. Reuse `shopping.displayLabel` for list labels. |
| Profile food rules (`never_use`, `avoid`, `stores`), escaped profile text, CSP header, quick-login lockout after 10 wrong codes (`forget: true`) | v0.23.5 | Parity checklist gains the food rules card and the lockout behaviour. The React build must fit the CSP in `vercel.json`: scripts only from the site and the pinned SDK, no inline script, API calls only to the site and `*.supabase.co`. |

### Review findings still open, now rebuild scope

| Finding | Where it lands |
| --- | --- |
| 10. No home-screen app or offline mode | D3 (offline reads + queued checks) plus a web manifest and icon in Stage 4. |
| 16. Recipe ingredient checkboxes are unlabelled; tapping the text does nothing | Already done here: `RecipePage` wraps each ingredient in a `<label>`. |
| 9 (rest). Every API call re-checks the login with `/auth/v1/user` | Backend follow-up, independent of React: verify the JWT locally (Supabase JWKS / `getClaims`). Measure first. |
| 19. Feta and pearl onions split across weight and volume | Shared `shopping-logic.js`; fix once and both clients get it. |
| Code health: patched-on-patched screens, `@ts-nocheck` browser files | Retired by the rebuild itself; do not port the wrappers. |
| Code health: dead `groceries()`, `syncGrocery()`, duplicate `GROCERY_STAPLES` in `app.js` | Delete at cutover with the legacy app, not before. |
| Code health: one save bumps `weekly_plans.revision` once per child row | Backend follow-up: bump once per save inside the RPC. Harmless until then. |
| Code health: Friday prep runs households one by one in a 60 s function | Fine for one household; revisit before inviting a second. |

The October baseline table (v0.22.0, "plan replacement is nontransactional", "boot awaits profile, active plan, prepared ideas, then dashboard") is historical. v0.23.0 made saves transactional and v0.23.2 runs the start-up calls side by side and shows a cached dashboard first.

## Decision register

### D1 — React application setup
Status: accepted by Mike on 2026-10-19 — A (Vite + React + TypeScript). A preview-only branch has a successful deployment; project access and initial hosted HTML retrieval succeed. Full protected hosted acceptance remains pending.

| Option | Pros | Cons |
| --- | --- | --- |
| A. React + TypeScript with Vite, client-side app | Focuses learning on React; fits an existing API backend; explicit browser architecture | Routing, server-data caching, and offline persistence need deliberate integration |
| B. React + TypeScript with Next.js | Integrated routing and server rendering options; room for future server features | Introduces another server/client model and overlaps with current API architecture |

Rationale for A is project fit, not a claim that Vite guarantees a faster app. React's official guidance generally favors frameworks, while also documenting build-tool setups for learning or existing constraints. Before implementation, choose exact supported dependency versions and confirm the available runtime satisfies them. Initial library candidates: React Router for navigation; evaluate a server-data cache library after defining cache ownership. Do not add a global state library by default.

References:
- https://react.dev/learn/build-a-react-app-from-scratch
- https://vite.dev/guide/

### D2 — Where the separate version lives
Status: accepted by Mike on 2026-10-19 — A (new frontend directory in the existing repository).

| Option | Pros | Cons |
| --- | --- | --- |
| A. New frontend directory in the existing repository, with a separate preview deployment | Keeps API/domain logic/tests and planning together; easier compatibility tracking | Requires deliberate Vercel build/output/routing setup so legacy production still works |
| B. Separate repository and preview deployment | Clear project separation; simpler standalone frontend layout | API contracts and shared logic can drift or require a shared package; cross-origin API/auth routing needs planning |

A separate version does not require a separate repository. Directory: frontend/ (created in the implementation branch). Use a feature branch for implementation; verify preview routes and API reachability before changing any production build settings. Offline service workers must have scopes/caches that cannot intercept the legacy app accidentally.

### D3 — Offline release scope
Status: accepted by Mike on 2026-10-19 — B (offline reads plus queued grocery check-offs and sundry intent), to be implemented in steps. Sample changes now persist offline; connected downloads are read-only. The queue core is implemented/tested but live replay is not delivered.

| Option | Pros | Cons |
| --- | --- | --- |
| A. Read previously downloaded recipes and groceries offline | Smallest scope; useful in stores/kitchens; simpler conflict handling | Shopping check-offs cannot be reliably saved offline |
| B. Offline reading plus queued grocery check-offs and sundry purchase intent | Supports the core shopping flow; immediate feedback with pending/saved distinction | Requires persistent queue, reconciliation, account/household scoping, and stale-item handling |
| C. Broad offline editing, including grocery additions/edits/deletes and planning drafts | Most flexibility | Substantially larger identity/conflict/recovery scope; delays parity |

AI generation, signup, quick-login verification, and membership changes require connectivity. Offline access must be limited to an explicitly designed previously authenticated local experience; it must not pretend to validate a new session offline. Cache expiration, sign-out, and account/household switching rules need review. Persisted data must be scoped to environment, user, household, and week.

For B: use absolute desired states rather than replaying toggle commands. Define behavior when two people set the same field differently, a plan has been replaced, an item is deleted, or membership/session validation fails. Pending changes must survive reloads and must never replay under another account. API compatibility and server support must be proven before promising automatic conflict resolution.

### D4 — Development data
Status: accepted by Mike on 2026-10-20 — fixtures followed by dedicated synthetic test households on the existing backend. Setup code is prepared; live provisioning is blocked on locally available Auth Admin credentials.

| Option | Pros | Cons |
| --- | --- | --- |
| A. Fixtures first, then isolated staging/test household before deliberate real-household testing | Repeatable development; protects current meal plans; no initial production migration needed | Requires preparing test accounts/data and choosing staging configuration |
| B. Connect the preview to the real household immediately | Realistic data right away | Preview writes can change or replace current meals/groceries; harder to test destructive flows |

Recommendation: A. A separate frontend URL does not isolate data. Prefer fixtures for initial UI work, an isolated backend environment where practical, or a dedicated test household with verified household isolation. The latter still shares infrastructure and is not equivalent to a separate backend. Verify redirect URLs, API origin/routing, and device-token/session behavior on the preview domain.

### D5 — Visual direction
Status: deferred until architecture choices and baseline are recorded.

| Option | Pros | Cons |
| --- | --- | --- |
| A. Refine the existing Mealz identity and navigation | Familiar; easier parity review; bounded scope | Less freedom to address structural UX issues |
| B. Redesign navigation and visual identity alongside the rewrite | More freedom and a stronger visual change | More product decisions; harder to isolate behavioral regressions |

Recommendation: A initially, with small navigation improvements discussed through phone-sized examples.

### D6 — Conflicting offline shopping changes
Status: accepted by Mike on 2026-10-19 — A (show both versions and ask which to keep). The review model, resolution logic, and phone example are implemented; connected writes remain disabled until atomic server checks and isolated hosted acceptance pass.

| Option | Pros | Cons |
| --- | --- | --- |
| A. Show the changed item and ask which version to keep | Preserves household intent; prevents silent overwrites | Occasional review step on reconnect; needs atomic server version checks |
| B. Let the last change received by the server win | Seamless reconnect; simpler product behavior | An old offline action can overwrite another member's more recent choice |

These options concern the same item/field. Replaced plans and deleted items always
need recovery rather than matching by ingredient name. Live implementation also
needs multi-tab serialization and durable acknowledgment checkpoints.

### D7 — Download lifetime on this browser
Status: provisional implementation choice for review; seven days, with sign-out clearing downloaded data.

| Option | Pros | Cons |
| --- | --- | --- |
| A. Seven-day offline reads (provisional default) | Covers a weekly shopping cycle; bounds stale local access | Requires an online refresh after expiry |
| B. Keep downloaded views until sign-out | Longer offline availability | More stale data and longer retention on a shared browser |

Offline access is to existing local downloads, not fresh authentication. No server
read or queued write is authorized by the offline view itself.

### D8 — Bringing this branch up to date
Status: done by Claude on 2026-12-08 as a pull request into this branch (not a decision Mike needs to make; recorded so the history is clear).

The branch was 37 commits behind `main`. `main` was merged in, with no conflicts outside this plan, whose `main` copy was newer and was kept. The root legacy app, API and migrations on this branch now match production v0.23.5, so React adapters are written against the current contract.

### D9 — Offline shopping conflicts, now that the server is last-write-wins for checks
Status: accepted by Mike on 2026-12-09 — B (latest tap wins). This replaces D6 (A) for check-offs and sundry intent; the review screen remains for deleted items and replaced weeks. Implemented the same day (see session log).

| Option | Pros | Cons |
| --- | --- | --- |
| A. Keep D6 as built: show both versions of a changed item and ask which to keep | Never silently overwrites another person's tap; review screen already built and tested | Needs per-item version checks the server no longer has (a new migration); asks a question in the middle of a shopping trip |
| B. Match the server: offline check-offs and sundry intent replay as last-write-wins; keep the review screen only for items that were deleted or whose week was replaced | No new backend work; behaves exactly like two phones online today; the review screen still guards real loss | An offline tap made earlier can undo a partner's later tap on the same item |

Recommendation: B. Two people rarely change the same item in opposite directions, the worst case is one item back on the list, and the online app already behaves this way.

## Investigation and delivery sequence

### Stage 1 — Baseline and architecture
Completed: source review above; working agreement; decision options; initial parity checklist.
Remaining:
- D1–D3 are resolved. D4 uses fixtures for the first increment; staging/test-household setup remains upcoming.
- Map API request/response contracts and reusable types/logic in detail.
- Record current mobile flows and measure cold/warm startup, repeat navigation, and AI calls separately.
- Define an honest performance comparison: same device/network/account/data, with actual request timings and visible-loading milestones.
- Capture existing sync and multi-member behavior; do not assume realtime updates exist.
Exit: agreed architecture, initial data/testing setup, parity scope, and measurable baseline.

### Stage 2 — Foundation and first complete flow
- Create isolated implementation branch and chosen frontend layout.
- Add strict frontend TypeScript checks without rewriting backend configuration.
- Establish route, auth, API, cache, and component boundaries.
- Prove build/deployment routing using a separate preview; keep legacy production entry point available.
- Build saved week → meals → recipe → grocery list using fixtures, then test-household data.
- Add grocery mutations and offline support to agreed scope in bounded increments.
Exit: phone-usable flow with clear loading/pending/error states, repeat navigation, and compatible grocery behavior.

### Stage 3 — Feature parity
- Add planning/generation/refresh/swap/feedback, profile and household/account flows.
- Reuse domain behavior; preserve week and grocery rules.
- Port behavioral tests to the new served build. Keep legacy tests until cutover.
Exit: parity checklist verified and household/auth separation proven.

### Stage 4 — Polish and transition
- Tune loading paths using measured evidence.
- Refine motion, focus, scroll restoration, touch targets, and accessible status feedback.
- Validate network loss/reconnect/reload, simultaneous household activity, sign-out, account switch, and stale queued actions.
- Compare legacy/rebuild behavior and performance on phones.
- Prepare concrete cutover and rollback steps; preserve database compatibility with both clients during transition.
Exit: Mike accepts the working preview and transition plan; production cutover follows that agreed plan.

## Quick-win candidates (not promised scope)

| Candidate | Benefit | Investigation needed |
| --- | --- | --- |
| Defer prepared ideas until needed | Earlier useful dashboard | Request dependency/timing measurements |
| Explicit week loading instead of legacy newest-plan hydration | Less redundant work; clearer state ownership | Verify onboarding and all week routes |
| Preserve scroll and focus on grocery mutations and return from recipes | Smoother phone use | Define navigation versus same-screen behavior |
| Consistent pending/saved/offline status | Makes persistence understandable | Durable queue and reconciliation contract |
| Larger touch targets and stable row identity | Easier shopping; smoother animation | Mobile layout/accessibility review |
| Undo deletion | Faster recovery from mistakes | Existing deletion markers/API restoration semantics; may require backend work |
| Smooth rapid check-offs (logged 2026-12-10 from Mike's phone test) | Tapping several items quickly stutters a little since rows stay put; fine for now | Profile the tap path (persist + publish + sync per tap, fade animation); consider batching storage writes and sends, and a lighter animation |

## Validation and boundaries

Current increment adds frontend/ and an independent frontend CI workflow on the implementation branch. Root application, backend, schema, auth settings, and Vercel configuration are unchanged. No production data was read or written by the React preview.

Validation completed locally:
- Strict frontend TypeScript check and Vite production build pass.
- Two served-build browser tests pass at 390 × 844: saved-week/meal/recipe/grocery navigation, unchanged recipe ingredient wording versus consolidated shopping names, purchase intent/check-offs, week isolation, reload reset, invalid-week recovery, no horizontal overflow, no uncaught page errors, and no /api requests.
- Vite development mode renders without page errors; phone screenshot inspected.
- Existing root typecheck, Vercel runtime smoke, release consistency checks, and all 110 unit/database tests pass.
- Local runtime is Node 24.19.0; CI is configured for Node 22. Browser download for Playwright 1.64.1 failed in this environment, so local browser verification used Chromium 134 through the explicit executable-path override. Standard CI browser installation and the full legacy browser suite have not been verified locally.
- Build output is approximately 279 kB JavaScript / 89 kB gzip. This is a fixture build, not a measured production performance improvement.

The first adapter attempt relied on browser globals and failed in the served build. It was replaced with Vite aliases and prebundling of the existing CommonJS exports; development and production-build browser checks then passed. The router is pinned to 8.4.0 rather than the newly published 8.5.0 after the package manager's minimum-release-age check rejected 8.5.0. No policy exception is retained.

Existing backend transaction debt and strictness gaps should be tracked separately. Do not expand the rebuild into an unbounded backend rewrite. Any required API change needs its own scoped compatibility and migration plan.

## Session log

### 2026-10-19 — Discovery kickoff and planning agreement
- Mike authorized moving ahead, requested maintained planning documentation and explicit multi-option decisions.
- Reviewed browser startup/state/navigation/grocery logic, backend examples, architecture/migration notes, package configuration, CI, and browser tests.
- Confirmed serial browser startup stages and failed-mutation rollback as investigation leads, not measured production diagnoses.
- Created this living plan and linked it from the roadmap.
- Presented D1–D3 for Mike's choice; D4 and D5 have stated recommendations and remain provisional.
- Next: incorporate Mike's decisions, finish contract/performance baseline, and prepare the isolated first-flow implementation.

### 2026-10-19 — Recommended combination accepted; first React increment
- Mike selected D1=A, D2=A, D3=B. No further approval is needed for these choices.
- Implemented a strict TypeScript React/Vite frontend with week, meals, recipe, and grocery routes, using invented sample data and existing week/shopping helpers.
- Added per-week grocery check-offs and sundry selections in React state; explicitly labelled reload-reset behavior. Cloud saves and offline persistence are not implemented yet.
- Added an independent served-build browser suite and frontend CI workflow, with no changes to legacy CI or production deployment configuration.
- Preserved the legacy app and backend. Added frontend/README.md for running the preview and learning the component/data flow.
- Recorded initial wire contracts and offline constraints in docs/react-frontend-integration-notes.md.
- Visual treatment is a proposed refinement for review, not a finalized redesign. Hash routing is a provisional preview detail.
- Validation and its environment limits are listed above. The implementation is saved in draft PR #23, not approved for production cutover.
- Next: review the sample phone flow, prove a separate preview deployment and authenticated read-only test-household access, then implement persisted offline reads and the approved shopping queue.

### 2026-10-19 — Hosted preview and offline/read integration
- Mike authorized continuing the hosted preview, authenticated test-household access, offline persistence, and shopping queue work.
- Both workflows for the first increment passed on GitHub, including the legacy Mealz suite.
- Created preview-only branch preview/react-rebuild with React build/output overrides; main and PR #23 keep the legacy deployment settings. Vercel reported the first React preview deployment successful.
- Preview URL: https://mealz-git-preview-react-rebuild-fumpster-dire.vercel.app/ . It is protected by Vercel SSO. Connector project inspection and authenticated fetch both returned 403 for team fumpster-dire/project mealz; no authenticated local CLI is available. Hosted content and live API/auth flows are not yet verified.
- Added existing-account password sign-in, scoped SDK storage, online identity and household checks, runtime response validation, saved-week reads, empty-data and connection errors, and read-only connected shopping controls.
- Added seven-day origin/user/household-scoped local downloads, app-shell offline reloads, sample shopping persistence, and sign-out/account-switch cache cleanup, including redaction in other open tabs. SDK parsing is deferred to connected mode. API/auth responses are not stored by the worker.
- Added and tested a queue core with ordered desired changes, per-ack checkpointing, ambiguous-retry recognition, scope/stale-row checks, and preservation of expired pending work. It is not connected to live mutations. D6 is the next product decision; atomic server conflict checks and multi-tab serialization remain implementation prerequisites.
- Existing Supabase project mealz-v0230-preview is inactive and belongs to PR #22 acceptance work. It was not resumed, modified, or replaced. No production database changes or new paid resources were created.
- Local validation: strict typecheck/build, six queue/cache unit tests, and four served-build browser tests cover API/auth mocks, read-only controls, offline reloads and edits, recipe/grocery navigation, new-tab offline access, and cross-tab sign-out isolation. These mocks do not establish live Supabase auth or RLS acceptance. Chromium 134 override/Node 24 remain the local environment; CI targets Node 22 and standard Chromium.
- Current shell is about 294 kB JS / 93 kB gzip; the separately loaded auth SDK is about 214 kB / 55 kB gzip. No production latency improvement is claimed.
- Next: restore connector access to the owning Vercel team/project, inspect the deployed preview and API target, coordinate isolated hosted household testing, resolve D6, then add conditional server writes and connect the queue in that isolated environment.

- Follow-up verification: the second React deployment also reported success. The final privacy fix adds storage-event redaction when another tab signs out; the four browser tests passed again, including reopening a downloaded household in a new offline tab. The final preview refresh is tracked on preview/react-rebuild.
- GitHub Actions did not report a run for the latest API-created implementation commits at the time checked. Local checks passed; do not describe the newest commits as CI-green until that is verified. Earlier foundation workflows remain confirmed green.

### 2026-10-19 — Conflict review policy accepted
- Mike selected D6=A: ask which version to keep when an offline shopping change conflicts with household data. This choice is settled; do not ask for it again.
- Added a reusable conflict review component showing the saved choice and household version. The sample route /#/preview/conflicts demonstrates both choices without changing household data.
- Keeping my change preserves the queued intent against the reviewed row version and requires another check before replay. A later household change pauses it again. Using the household version removes that item's queued changes while preserving other pending items.
- Removed items cannot be recreated automatically. Replaced plans cannot receive old item edits; the user can open the current household list instead. Stale review decisions are rejected.
- Validation: strict frontend build/typecheck, nine queue/cache unit tests, and five served-build browser tests pass locally, including both phone review choices and the existing offline/auth flows. Phone layout inspected. No backend, schema, auth configuration, or production deployment changes in this increment.
- Preview refresh uses the existing preview-only branch and original deployment protection. Existing Vercel connector access is still the hosted acceptance dependency; no unchanged access probes or protection changes were made.
- Next: implement atomic server-side write preconditions and multi-tab queue coordination, connect review actions to persistent live replay in an isolated test household, and complete hosted acceptance once Vercel access is restored.

### 2026-10-20 — Vercel unblock guidance
- Mike asked what is needed to unblock Vercel. Fresh project inspection still returns 403 forbidden for team fumpster-dire / project mealz; the connected identity returns no visible teams.
- This confirms missing access in the current connection, without establishing whether its cause is the signed-in account, the integration's team/project selection, or revoked membership. No account or deployment settings were changed.
- Next user action: verify the Mealz-owning Vercel account can open the team/project in the dashboard, then manage/re-authorize the Vercel connection for that team and project. Reconnecting without correcting scope is not a verified fix. Keep deployment protection enabled; no API token needs to be pasted into chat.
- Once updated, verify project inspection and protected-preview access before resuming hosted acceptance. Documentation-only update; no application tests needed.

### 2026-10-20 — Access retry after connection changes
- Mike requested another check. Project inspection still returns 403 forbidden for fumpster-dire / mealz; team listing still returns no teams. Access is not restored, and hosted preview acceptance remains blocked.
- Prior local CLI inspection found no authenticated fallback. No unchanged retries or deployment protection changes were made.
- Next diagnostic: establish whether Mike can open the owning team's project dashboard in his browser; this separates Vercel account/team access from the ChatGPT connection's authorization.

### 2026-10-20 — Browser dashboard access confirmed
- Mike supplied a screenshot showing the Mealz dashboard under FumpsterDire at vercel.com/fumpster-dire/mealz. His browser account can access the intended project; the screenshot also shows production Ready and the React preview branch listed.
- The connector's earlier 403/no-teams result therefore differs from his browser access. This narrows the issue to the connection's identity/authorization or connector behavior; the precise cause remains unproven.
- Next: inspect the Integrations entry visible in the dashboard sidebar to establish whether the connection has a manageable installation. Avoid repeating reconnect instructions without new evidence. Screenshot is not hosted React acceptance.

### 2026-10-20 — Connection identity confirmed; no installed integrations
- Mike reports the Vercel Integrations page has no installed integrations. The earlier integration-permissions path was conditional and does not provide a fix for this connection; do not ask him to install an unrelated integration.
- A new authenticated-user diagnostic succeeds: username mikayyy, defaultTeamId team_5eaTwY5ccwceeD1SCyLvpHaO, matching the intended project team. Earlier team listing was empty and scoped project inspection returned 403. Wrong account is less likely; limited authorization or connector behavior remains unresolved.
- No verified automatic repair or authorization-management tool is available. Next inspect the ChatGPT Vercel connection details/authorization screen before prescribing further changes. Alternative: user-approved browser fallback for preview acceptance while connector access is investigated. Do not repeatedly reconnect without new evidence.

### 2026-10-20 — ChatGPT plugin screen inspected
- Mike supplied the ChatGPT Vercel plugin overview screenshot. It shows Manage, Try in chat, and an Apps section with Vercel, but no account authorization details or team selection.
- Next visible navigation: open Manage and inspect its available connection options. No new API probes, permission changes, or reconnects were made.

### 2026-10-20 — Connected account settings inspected
- Screenshots show the expected connected email, OAuth authorization, and ChatGPT permission set to Allow low-risk. They do not show Vercel team grants. The permission control governs ChatGPT action approvals and is not evidence of Vercel API team access.
- The visible account row has an ellipsis menu; inspect its available account-management actions before prescribing another reconnect. No permission or skill-toggle changes are needed based on these screenshots.

### 2026-10-20 — Account reconnect action located
- Mike reports the connected-account menu offers Rename, Reconnect, and Disconnect. Reconnect is the available account-specific authorization action.
- Next: use Reconnect, inspect the Vercel authorization flow for a team/project selector, and authorize FumpsterDire / mealz if offered. If no selector appears, record that rather than assuming scope was corrected. Reconnect is a diagnostic attempt, not a verified fix; recheck project access after completion.

### 2026-10-20 — Vercel connection restored
- After Mike completed the account-specific Reconnect action, project inspection succeeds for fumpster-dire / mealz. The production deployment reports READY.
- Authenticated fetch of https://mealz-git-preview-react-rebuild-fumpster-dire.vercel.app/ succeeds with HTTP 200 and the expected mealz React preview HTML, including built JS/CSS asset references. Deployment protection remains enabled.
- The connector-access blocker is resolved. This verifies hosted shell retrieval, not rendered UI, live Supabase authentication, household isolation, or offline replay acceptance. Next resume hosted acceptance and isolated test-household setup before enabling connected shopping writes.

### 2026-10-20 — Hosted acceptance preparation and access review
- Mike authorized continuing verification. Inspected deployment dpl_6CvAQsLuwBNa1CqeRGCqG7KgQuqy: READY, preview/react-rebuild at e93c305c7aad6c2aa67e52815c9e4085165b1197, matching the conflict-review increment. Confirmed preview-only React build/output configuration in GitHub and no preview cron entry.
- Environment metadata confirms SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SECRET_KEY entries targeted to Preview; no branch-specific entries were returned for preview/react-rebuild. Values were not decrypted or shown. This establishes presence, not database identity or correctness.
- Automatic approval review rejected creation of a preview share link, and then rejected the authenticated-fetch tool because it also creates/reuses an authentication-bypass link. Reason: testing authorization did not explicitly authorize temporary share access to the protected deployment. No alternate bypass, protection change, or repeat attempt followed. Project access itself remains restored.
- Concrete requested access: a temporary link for this React preview only, used privately for verification; a newly created link expires in 23 hours according to the tool. Existing valid reused links can have a different expiration. Possession of the link grants deployment access, so it must not be published. Await explicit approval before using these tools again.
- Source review identifies a test candidate: frontend/src/data/api.ts uses credentials:omit for same-origin API fetches. That may omit the deployment-protection cookie even after the document opens; reproduce before changing it.
- Acceptance sequence after access: render phone week/meals/recipe/groceries and conflict examples; inspect browser errors and asset/service-worker requests; GET public auth config and establish backend project identity; verify application-auth 401 for protected APIs; select an isolated backend/test household before credentials or writes; then verify live sign-in, household/week reads, and offline/sign-out boundaries.
- Options: approve private temporary preview access (enables automated hosted checks, but anyone holding the link can access the deployment) or use manual signed-in browser checks (avoids creating a share link, but requires Mike to run/relay acceptance observations). Recommend the temporary preview link with explicit approval. No app, schema, environment, or deployment protection settings were changed, and no new application tests ran this turn.

### 2026-10-20 — Automated acceptance and protected API fix
- Mike explicitly authorized temporary preview access and automated testing. Reused an existing private preview link; it was not published in documentation or the final response. Deployment protection remains enabled.
- Hosted browser: saved-week → meals → recipe → groceries rendered; recipe wording and consolidated cucumber quantity matched; check-offs and rice purchase intent/purchased state survived reload. Both conflict-review choices produced the expected explicit outcome. These hosted checks used the cloud browser's normal viewport; phone sizing and network-loss simulation were checked locally.
- Found a real hosted connection failure: Open my household returned Failed to fetch. frontend/src/data/api.ts omitted cookies. Changed API fetches to credentials:same-origin so deployment-protection cookies accompany same-origin requests; Bearer-token application auth remains in place. Added a cookie-required API fixture to the existing connected browser test. The test fails with the old omit behavior and passes with the fix.
- Validation: strict TypeScript/Vite build, nine unit tests, and all five served-build browser tests at 390×844 pass using Chromium 153 from a temporary npm-installed test runtime. Coverage includes offline reload/edits, read-only mocked household loading, new-tab offline reads, cross-tab sign-out clearing, and conflict choices. Standard Playwright browser download returned an invalid archive; no repository dependency was changed for the runtime workaround. This does not prove live Supabase/RLS acceptance.
- Saved fix to draft PR #23, feature commit e4b07aa9190a56b28635588603cd6951189db8f1. Refreshed only preview/react-rebuild at abd9d57923367d436ee38cd934a60f6ce87ed186; Vercel deployment dpl_9pc77JK9ej2G8iaQLfWF4YwtG3Gh is READY. Hosted browser confirmed the new JS asset index-Bh7Wjhn8.js and successful sign-in initialization without the prior fetch error. Latest commit workflow query returned no runs; do not describe GitHub CI as green.
- Auth config endpoint returns HTTP 200 with enabled=true and production project zyqlarqlzmmcitgiqyqm. Protected household and weeks APIs return HTTP 401 without Mealz authentication. No passwords were entered, no household records were read, and no live grocery writes were enabled.
- Existing separate Supabase project mealz-v0230-preview (haqifhywyswptyykncnm) remains INACTIVE; it belongs to PR #22 acceptance work. No backend, database, paid resource, environment settings, or production app code was changed.
- D4 implementation decision now needs resolution: A) dedicated synthetic accounts/test households in the existing backend — quickest and retains infrastructure, but shares production infrastructure and requires household isolation checks; B) reuse the separate preview backend — stronger environment isolation, but requires restoring it, checking PR #22 schema compatibility, and branch-scoped Vercel configuration. Recommendation for this personal project: A for bounded read-only acceptance and later deliberately scoped shopping tests; B before broader backend experiments. Neither is implied to be fully isolated merely by a separate frontend URL.
- Next: resolve D4 setup, provision synthetic test data in the chosen environment, then exercise real sign-in/household/week responses and two-household isolation. Keep connected shopping read-only until atomic server preconditions and multi-tab queue coordination are implemented and verified.

### 2026-10-20 — Test-household approval and pending migration investigation
- Mike approved dedicated synthetic test households on the existing backend and asked whether earlier Supabase migration work must be resolved first. D4 is accepted; no further approval is needed for that data strategy.
- Reviewed open draft PR #22 at 2b3cbde141e8943248d338582d6fc7764fbaa0b3, release-v0.23.0-handoff.md, local-supabase.md, preview-cost-policy.md, and transactional migration 20261006015243_transactional_week_saves.sql. This is backend transactional-save/revision/idempotency work, separate from the React rewrite.
- Its separate free Supabase preview haqifhywyswptyykncnm remains INACTIVE. Release records explain that it was paused at the end of a bounded temporary test session, not during a partially applied production migration. Hosted signup/login/save/grocery acceptance remained open. Do not resume it automatically or treat its local prototype baseline as a production migration.
- Read-only production schema checks confirm all ten current public tables have RLS enabled. weekly_plans.revision, transactional save/mutation RPCs, receipts table, and unique active-household-week index are absent. Only two historical migrations appear in the hosted ledger despite later schema features being present; do not rerun historical backfills or insert invented migration history.
- Conclusion: no migration is needed to continue React UI/read-only household acceptance on today's schema. Before new live-save/offline replay work, coordinate the backend contract and PR #22 rollout. The migration's unique index is incompatible with the old create-before-delete save path; SQL alone would break replacement saves. A coordinated write pause, code/database switch, old-tab reload, and post-switch validation are required for production release.
- Recommended order: continue React reads/UI and synthetic fixtures in parallel; finish PR #22's isolated hosted acceptance before production backend rollout; then adapt React writes to that accepted contract. Alternative: implement a smaller guard on the existing backend, with less immediate scope but duplicated concurrency work and more integration risk. No production migration, merge, write pause, or preview restore occurred.
- Prepared scripts/setup-react-test-households.mjs and docs/react-test-households.md on the React implementation branch: explicit dry-run default, fixed approved project, explicit existing-backend acknowledgment, synthetic Auth metadata/email guards, private checkpoints, two households/three users, complete sample weeks, and actual user-token Auth/RLS read checks. This uses the supported Auth Admin API and no email or AI calls; it never inserts password records directly into auth.users.
- Provisioning blocker: the connected Vercel sensitive secret entry returns metadata without a decryptable value; Supabase exposes no Auth Admin account-creation tool/server key; no server key exists in the workspace environment. A one-time local run with the existing server secret and publishable key supplied privately in environment variables is needed. Do not paste keys into chat or command arguments.
- Validation completed: Node syntax check, credential-free dry run, ignored private-state path, and guard rejection for missing acknowledgment, wrong project URL, or absent credentials. No live fixtures were created and no real household records were modified. Live script/Auth/RLS/hosted acceptance remains pending, not passed.

### 2026-12-08 — December review folded in (Claude)
- Context: a code and UI/UX review of `main` (86acd9c) produced a seven-step work order. Mike approved it; steps 1–6 shipped as v0.23.2–v0.23.5 on 2026-12-08 (PRs #27–#30). Step 7 is this update.
- Merged `main` into this branch (D8). The only conflict was this plan; `main`'s copy carried the later October log entries and was kept, then extended.
- Added "December 2026 review carry-overs": what changed under the rebuild, and which findings are now rebuild scope. Parity checklist gains five v0.23.3–v0.23.5 items.
- D4 is superseded in practice: every preview, this branch included, now uses the separate `mealz-v0230-preview` project. The October Auth Admin blocker no longer applies.
- Opened D9: with item-level checks now last-write-wins on the server, recommend replaying offline check-offs the same way and keeping the review screen for deleted items and replaced weeks.
- Merge fallout fixed: `WeeklyPlan.revision` is now required by the shared types, so `parsePlan` reads it, and the connected-test fixture sends it as the real API does.
- Validation: root 216 unit and 32 browser tests, root typecheck, frontend strict build, 9 frontend unit tests and 5 served-build browser tests pass (Chromium from `/opt/pw-browsers`). No backend, schema or production change in this update.
- Next: Mike chooses D9. Then connect the grocery screen's writes to the item-level API (`PATCH /api/plan`) behind the queue, seeded and tested against the preview project, and label the recipe checkboxes (finding 16).

### 2026-12-09 — D9 accepted; connected grocery writes (Claude)
- Mike chose D9 B: latest tap wins. `flushQueue` no longer pauses on "someone changed this item"; it still pauses for a replaced week or a deleted item, and still refuses to replay under another account or household.
- `flushQueue` now checks the account once and reads each week once per flush, instead of once per queued tap.
- `writeGrocery` sends `expectedRevision` from the downloaded week (`SavedWeek.revision`). The server ignores it for check-offs since v0.23.2 but still requires a positive number.
- `MealzProvider`: live and downloaded households can now check off items and toggle staples. Every tap is saved to this device first; live mode then sends it. Sends are serialized in the tab and across tabs with a Web Lock where available. Coming back online sends the queue (a downloaded household reconnects first). Signing in again keeps queued taps and shows them on top of the fresh download. A queued tap whose item or week is gone shows the existing review screen.
- Grocery screen says what is happening: "Changes sync to your household" or "N changes are saved on this phone". The header no longer says "read-only".
- Validation: frontend strict build, 9 unit tests (a new last-write-wins test replaces the old keep-mine rebase test), 6 served-build browser tests, including a new one: online tap → PATCH with revision 3; offline tap queued; a partner change meanwhile; reconnect → the offline tap wins.
- Not yet: hosted acceptance against the preview Supabase project with real sign-in (needs the preview project restored and a synthetic household seeded there), and grocery add/edit/delete (D3 option C, not in scope).
- Next: hosted acceptance on the preview project, then planning/generation parity (Stage 3).

### 2026-12-10 — Hosted acceptance on the preview project; rows stay put (Claude)
- Mike applied the v0.23.5 migration to the preview project. This branch's Vercel preview served the React build (a temporary "PREVIEW ONLY" vercel.json commit, reverted before merging) against the preview Supabase project, with the production CSP. Auth config and the CSP header were verified there.
- Mike's phone test on the synthetic test B household: two online check-offs and one offline check-off (airplane mode, then reconnect) all reached the database (spinach 15:13:54 UTC, avocado 15:15:18, broccoli 15:15:24). No CSP problems were reported.
- Found: two accidental checks (black beans 0.4 s after avocado, bell pepper 1.2 s after broccoli), confirmed by Mike. A checked row jumped to the bottom of its section at once, so the next row slid under his finger.
- Fix: rows keep the order they had when the list opened; a checked item moves down the next time the list opens. Tap feedback is a short fade and strike-through, skipped under reduced motion. Mike suggested an animation; an animation alone would still move rows under the finger, so the rows stay put and the animation is only feedback.
- Validation: 9 frontend unit tests and 7 served-build browser tests, including a new "rows stay put" test.

### 2026-12-14 — Stage 3 begins: plan a week in React (Claude)
- Mike said to move ahead with the roadmap. Stage 3 starts with planning and generation, the largest piece left.
- New `/plan/:weekStart` screen, reached from a "Plan this week / next week" card on the weeks screen (or "Plan this week again" on a saved week). It follows the current app: the same week rule (this week Monday–Thursday, next week from Friday), days, use-up and notes, the same idea counts (6, or days + 2 up to 9), prepared ideas when there are no weekly overrides, "show different ideas" naming the previous set, picks mapped to days in the order they're made, then recipes and the v0.23.0 whole-week save.
- Uses the existing routes unchanged: `/api/profile`, `/api/pregenerated-ideas`, `/api/generate-ideas`, `/api/expand-meals`, `/api/plan` (POST). No backend or schema change.
- Saving: recipes are kept on the device until the save succeeds, so "Save my week" never writes new recipes, and a retry reuses the same request key (the server replays a save that already landed). If someone else in the household saved the week meanwhile (409 `WEEK_CONFLICT`), nothing is replaced until the user taps "Replace it with my dinners", which reads the current revision and saves with a new key. "Keep theirs" leaves the week alone.
- The draft (days, notes, ideas, picks, unsaved recipes) is stored under the account's private storage prefix, so signing out removes it. Planning needs a connection; the downloaded (offline) copy says so and groceries keep working.
- Sample mode has an on-device planner with canned ideas, so the demo covers the whole flow without calling the API.
- Also: API errors from a gateway (HTML body, e.g. a Vercel 504) no longer surface as a JSON parse error; generation calls get a 58 s client timeout instead of 12 s.
- Not yet in React: meal swap, make-again feedback, profile and household editing. Those are next in Stage 3.
- Validation: 12 frontend unit tests (3 new) and 9 served-build browser tests (2 new: sample-mode planning with no API calls; connected planning covering the profile payload, different ideas, day order, a gateway-timeout save retry with the same key after reload, and the replace-only-when-asked conflict path).

### 2026-12-14 — Stage 3: swap a dinner and "make again" (Claude)
- Mike merged v0.24.0 (the "how we shop" guide) to production and said to go ahead with swaps and make-again. Main (v0.24.0) was merged into this branch first.
- Swap: a "Swap" button on each dinner opens `/weeks/:weekStart/swap/:mealId`, asks `/api/swap-meal` for two alternatives (with the week's other dinners, profile, and the week's use-up and notes, as the current app sends), and saves the whole week through the v0.23.0 save with the chosen recipe on the same day. The server rebuilds groceries and keeps check-offs and hand-added items. Leaving the screen cancels the request.
- If someone in the household changed the week meanwhile (409), the swap is applied to their newer copy (same day replaced, everything else theirs) and saved once more with a new key. A failed save keeps the choice and retries with the same key.
- Make again: a toggle on each dinner sends `/api/feedback` (item-level since v0.23.2) and shows the server's tags; a failure puts the toggle back and says why. Changes go through a new provider `updateWeek`, which edits the latest copy so grocery taps made meanwhile are not lost.
- Saved weeks now keep their use-up and notes (from `weekly_plans`) for swap prompts. Swap and make-again need a connection; the downloaded copy shows the make-again mark read-only. Sample mode swaps and marks on the device.
- Not yet in React: profile and household editing (next), account flows.
- Validation: 13 frontend unit tests (1 new) and 11 served-build browser tests (2 new: sample swap and make-again with no API calls; connected swap covering the request payload, the conflict merge onto a newer week, and make-again feedback).

### 2026-12-14 — Stage 3: profile and household screens (Claude)
- Mike said to move ahead with the profile and household screens.
- `/profile`: adults and children counters, the same diet groups ("No Dietary Restrictions" clears the others), food rules (never use, avoid, stores; comma lists parsed like the current app), kitchen equipment with Clear, and Save through `POST /api/profile`. Saving also clears the Friday prepared ideas on the server, as before. Sample mode keeps a sample profile on the device.
- `/household`: household name, role, the current code's last four characters, and for owners "Create a new invitation code" (shown once). Linked from the account banner, with Profile.
- An account with no household now gets a setup screen (create, or join with a code) instead of an error. After creating, the new code is shown once, then "Set up your profile" opens the profile.
- The plan screen shows the current app's use-up conflict warning (diet and food rules, via `householdUseUpConflicts`) and links to the profile.
- Banner and sign-in copy no longer say the preview is read-only.
- Not yet in React: account flows (signup, password recovery/change, remembered accounts and PIN), member removal (not in the current app either).
- Validation: 14 frontend unit tests (1 new) and 13 served-build browser tests (2 new: sample profile edits flow into planning with no API calls; a new account creates a household, sets up its profile with the exact payload, and the owner replaces the invitation code).

### 2026-12-16 — Stage 3: sign-in, passwords and quick login (Claude)
- Mike said to go ahead with the account flows.
- Sign-in screen: "Who's planning?" lists remembered accounts on this device; tapping one asks for the 4-digit code (`/api/quick-login` unlock, then `verifyOtp` with the returned token hash). Links to create an account, reset a password, and the sample household.
- Create account uses `signUp` with the app's own address as the email redirect, then says to check email (or opens directly if the project doesn't require confirmation).
- Reset sends `resetPasswordForEmail`. Supabase email links put the session (or an error such as an expired link) in the URL hash; the provider reads that before the router does, cleans the URL, and opens "Choose a password" for a recovery link.
- After a password sign-in on a device that doesn't remember the account, Mealz offers "Make this device yours?" (name + code twice, or "Not now").
- Household screen gains "Sign-in on this device": set or change password, set up or change the quick-login code, turn quick login off. A session opened with a code must confirm the current password before changing it, like the current app.
- Ten wrong codes: the server answers `forget: true`, the device drops the account and shows sign-in.
- Remembered accounts use the same `localStorage` key as the current app, so switching clients keeps them.
- Not verified on a host yet: real email links (needs the React preview origin in the preview project's Auth redirect URLs) and quick login against the preview database.
- Validation: 17 frontend unit tests (3 new for remembered accounts and email-link parsing) and 18 served-build browser tests (5 new: sign-up and reset request; reset link to new password; expired link message; quick-login setup, wrong and right code, reauth before password change, turn off; lockout forgets the account).
- Hosted test, first finding (Mike): Tuesday's home screen offered only this week. The weeks screen now always shows this week and next week, like the current app: a plan card for an empty one, "Plan … again" on a saved one. Next week leads Friday to Sunday.
- Hosted test, second finding (Mike): fast check-offs flicked back to unchecked. Cause: a sync wrote each acknowledgment from the copy it started with, so a tap made while a write was in flight was dropped from the screen and from the queue. `flushQueue` now re-reads the saved queue before each step and after each answer. New unit test and a slow-server browser test; both fail on the old code. This is likely also the "stutter" logged on 2026-12-10.
- Hosted test, also found: the shared OpenAI key had been revoked (401). Mike replaced it; production and the preview were redeployed.

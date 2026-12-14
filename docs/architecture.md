# Mealz architecture notes

## State ownership

Mealz intentionally separates state by lifetime:

- **Profile**: adults, children, diet tags, equipment, stores. Persistent and cloud-backed. Household size remains a property of the Profile.
- **Weekly draft**: cooking days, use-up ingredients, weekly notes. Session-only until a plan is built.
- **Saved week**: meals, recipes, groceries, checked grocery state. Cloud-backed and identified by `week_start`.
- **Prepared ideas**: disposable cache for a future week. Cloud-backed with `status=ideas` and invalidated when Profile settings change.
- **Local storage**: resilience/cache only. It should not be treated as the source of truth when cloud data is available.

## Profile model

The canonical Profile belongs to a household in `profiles`, uniquely keyed by `(household_id, profile_key)` with `profile_key='default'`. Saves use an atomic upsert. Members share the Profile and meal data through membership-based RLS. The historical SQL migrations preserve prototype data; runtime APIs no longer read or write legacy Profile rows.

Since v0.23.5 the Profile also owns the household's food rules: `never_use`, `avoid` and `stores` (text arrays). `foodRulesInstruction` in `api/_lib/profile.ts` turns them into prompt text for ideas, recipes, swaps and the Friday prep; no prompt hardcodes them. When a caller sends no value (an older client) the server uses the old defaults for prompts and leaves the stored columns untouched on save; an empty list means "none".

Since v0.24.0 every recipe and swap prompt also carries one fixed "how we shop" guide (`SHOPPING_GUIDE` in `api/_lib/shopping-guide.ts`), and each recipe in a week is told the week's other dinners (`weekContext`). Recipes are still generated in parallel, one request per dinner; the shared guide and week list are what keep them consistent. The guide mirrors the grocery `PACKAGES` in `shopping-logic.js`, which remain the safety net.

## Week identity

A Mealz week always runs Monday through Sunday. New work should pass an explicit `week_start` (`YYYY-MM-DD`) whenever reading or writing a saved plan. Avoid adding new flows that mean “latest active plan.” The legacy boot hydration still supports that fallback for compatibility and should be removed once all boot state is week-explicit.

## Client structure

- `app.js`: primary screens and meal/grocery workflows.
- `auth-client.js`: password auth/recovery, persistent Supabase sessions, authenticated fetch, and account-change invalidation.
- `account-client.js`: the top bar's account menu (account, sign out with a confirm); resolves membership before boot, Create/Join onboarding, Account settings, and household-scoped browser cache keys. Startup waits for dashboard rendering before opening first-time Profile setup.
- `weeks.js`: week dashboard and explicit week navigation/cache. An empty current week can be planned as well as next week. This week's card comes first Monday to Thursday, next week's Friday to Sunday (`nextWeekFirst`).
- `grocery-order.js`: the saved grocery list (tap to check, edit mode, Undo-delayed deletes, staples). A waiting delete is flushed when the screen changes or the page is hidden, and is sent with `keepalive` for its own week even if another week is open.
- `navigation-polish.js`: breadcrumbs, plus the week bar on meals and groceries (back to weeks, the week's dates, a meals | groceries switch). Screens that re-render themselves call `MealzChrome` so the header never changes style.
- `history-nav.js`: one browser-history entry per screen (`history.state` = screen, week, recipe id) so the phone's Back/Forward moves between Mealz screens. The URL never changes, so auth recovery links keep the address bar and a reload opens the dashboard.
- `shopping-logic.js`: grocery consolidation rules and display labels (`displayLabel` pluralizes unit-less counts).
- `shared-logic.js`: pure deterministic logic that can run in both browser and Node tests.
- `client-foundation.js`: small cross-screen behaviors only: weekly draft capture, dietary conflict warnings, Profile labels, and scroll reset.

Feature files should avoid redefining unrelated global functions. Shared deterministic behavior belongs in `shared-logic.js` so it can be tested.

## Server structure

Shared helpers live under `api/_lib/`:

- `supabase.js`: REST client, encoding, timeout/error handling.
- `openai.js`: Responses API request, Structured Outputs, token limits, usage timing.
- `profile.js`: common Profile prompt language.
- `profile-store.js`: canonical household Profile persistence with no legacy fallback.
- `rate-limit.js`: atomic Postgres rate limiting across serverless instances. Missing limiter infrastructure fails closed.
- `schemas.js`: strict AI response schemas.
- `telemetry.js`: structured Vercel logs for latency, errors, retries, and token usage.

New API endpoints should use these helpers rather than duplicating request code.

## Plan replacement

Local v0.23.0 work replaces independent REST writes with `mealz_save_week`, a user-scoped `SECURITY INVOKER` transaction. `api/_lib/plan-save.ts` validates the draft and reconciles authoritative groceries with `shopping-logic.js`. The RPC locks the household/week, checks the caller and reconciliation snapshot revisions, updates the stable plan and child graph, and records a household/user request receipt atomically. Failed writes, including prepared-ideas cleanup, roll back together. A receipt replay returns the current complete graph for that plan without repeating writes.

Grocery and meal-feedback RPCs lock the week and advance its revision but, since v0.23.2, do not compare the caller's revision: they change one named row, so two household phones shopping together never block each other. Whole-week saves still compare revisions, so a save built from an older snapshot cannot undo their changes. Child-write triggers advance revisions for direct REST changes too. A partial unique index enforces one active plan per household/week. Stale writers get HTTP 409. `mealz_week_result` returns the graph and revision from one SQL snapshot. Missing infrastructure fails closed; there is no legacy save fallback or service-key retry.

Browser pending drafts use the authenticated household/account cache key. Reload does not auto-upload cached plans. Explicit retry reuses the request key; conflict recovery loads the current week, retains the draft, and requires review before issuing a new key. Late save/mutation responses are ignored after account/week changes.

The migration is applied in production (2026-12-08). Its unique rule is incompatible with the old save implementation, so production must never run pre-v0.23.0 code. See [stage 2](release-v0.23.0-stage-2.md) for the deployment window and verification evidence.

## Start-up

After the first visit, `account-client.js` remembers the confirmed household (`mealz:<user>:last-home`) and the dashboard (`dashboardCache` in the household's cached state). A returning visit draws that dashboard at once. Household, Profile, latest week, prepared ideas and weeks are then requested together and applied in a fixed order; a person who opens another screen meanwhile is not pulled back. The first visit on a device still confirms the household before loading data. On the server, `requireUser` remembers a verified token for up to 60 seconds on a warm instance (never past its expiry); database calls still run with the user's own token under RLS.

## On-demand generation

The local v0.23.0 generation routes delegate to `api/_lib/generation-routes.ts`. A response wrapper owns one 50-second budget covering authentication, membership, rate limiting, preferences, model calls/retries, validation and response assembly. Signals propagate through auth/database/AI helpers; promise races prevent a late response if a transport ignores abort. Only complete batches are returned, and generation never writes saved-plan data.

AI attempts receive at most 35 seconds within the remaining request time. One transient retry is allowed only when its delay, eight seconds of generation and a one-second response reserve fit. Provider quota/invalid/output errors are not retried. Browser generation uses a 55-second delivery allowance, preserves saved state on failure, cancels on navigation, and ignores stale account/week responses before saving. Request IDs and fixed timing/outcome fields support diagnostics without household text or provider error messages. See [stage 3](release-v0.23.0-stage-3.md) for tests, limitations and preview gates.

## Quick-login privileged access

`api/quick-login.js` uses `SUPABASE_SECRET_KEY` (service role) only to issue an
admin-generated magic-link token hash during unlock. All subsequent requests use
the resulting Supabase user session. The Supabase client is configured with
`persistSession: true` and `autoRefreshToken: true`, so after a successful unlock
a normal session is persisted and auto-refreshed in browser storage.
Trusted-device records and the rate-limit table are service-only and cannot be
read by authenticated or anonymous browser roles.

Since v0.23.5 each wrong code calls `mealz_record_pin_failure`, which counts
misses atomically and revokes the device at 10 in a row; a correct code resets
the count. A locked, revoked or unknown device answers with `forget: true`, and
the browser drops the remembered account and shows the normal sign-in.

## Security headers

`vercel.json` sends a Content-Security-Policy on every path: scripts from the
site and `cdn.jsdelivr.net` (the pinned Supabase SDK) only, no inline script,
network calls to the site and `*.supabase.co`, fonts from Google Fonts, no
framing and no plugins. Inline `style` attributes are still allowed because the
vanilla screens use them. Any new third-party script or API host must be added
there, and `tests/browser/profile-rules.test.js` fails on any CSP violation.

## Known technical debt

- **Live generation timing and Friday preparation.** On-demand generation is bounded locally; preview performance and the separate multi-household cron's resumability/scaling remain unverified.
- **Implicit week fallback.** The legacy boot hydration can still read the newest
  active plan without an explicit `week_start`. New code should always pass an
  explicit `week_start`; the fallback should be removed once all callers are
  week-explicit.
- **`owner_user_id` still populated.** `api/plan.js`, `api/_lib/profile-store.js`,
  and `api/prep-next-week.js` still write `owner_user_id` for compatibility.
  The field is no longer required and will be removed once migrations are confirmed
  on all production installations.
- **Self-service household leaving/ownership transfer** remains future work.
- **Grocery normalization** is intentionally conservative; unit conversion rules are
  additive and roadmap-tracked.
- **Typecheck.** Run `pnpm typecheck` to verify TypeScript contracts. Eight
  browser-global files use `@ts-nocheck` (see `docs/typescript-migration-baseline.md`).

## Environments

| Vercel environment | Supabase project | Notes |
| --- | --- | --- |
| Production | `mealz` (`zyqlarqlzmmcitgiqyqm`) | Real household data. |
| Preview (every branch) | `mealz-v0230-preview` (`haqifhywyswptyykncnm`) | Synthetic accounts only. Free project, paused between test sessions; restore it before using a preview URL. |
| Development (`vercel dev`) | as configured locally | Prefer the local Supabase stack (`docs/local-supabase.md`). |

Since 2026-12-08 the unscoped Preview `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` point at the preview project. The old Preview copies of the production values were deleted the same day; never add production values to the Preview environment again. A preview deployment never reads or writes production data. While the preview project is paused, preview sign-in and API calls fail; that is expected.

Every migration applied to production is also applied to the preview project, in manifest order. Preview users must be created in the preview project (Auth); production passwords do not work there.

## Migration state

All required migrations must be applied in Supabase before deploying the application.
The canonical order is:

1. `migrations/2026-09-14_profiles.sql`
2. `migrations/2026-09-15_user_ownership_rls.sql`
3. `migrations/2026-09-15_households.sql`
4. `migrations/2026-09-16_household_compatibility.sql`
5. `migrations/2026-09-17_account_security.sql`
6. `migrations/2026-09-21_trusted_device_login.sql`
7. `migrations/20260921194345_supabase_hardening_v0202.sql`
8. `migrations/20260921212102_editable_groceries_v0210.sql`
9. `migrations/20260924161500_sundry_intent_v0220.sql`
10. `migrations/20261006015243_transactional_week_saves.sql` — applied 2026-12-08
11. `migrations/20261208150000_item_level_grocery_mutations.sql` — applied 2026-12-08 (functions only; safe before or after the app deploy)
12. `migrations/20261208190000_profile_food_rules.sql` — v0.23.5; apply BEFORE the app deploy (the app writes the new columns, and schema probes require them)

### Migration verification

Migration verification runs in two layers:

- **Offline** — `pnpm migration:validate` applies all migrations to an in-process
  PGlite database and checks the resulting schema (tables, columns, indexes,
  functions, RLS, grants, idempotency). No live credentials needed.
- **Live** — `pnpm migration:live` probes the live Supabase database for every
  required table and column from the manifest using read-only SELECT probes.
  It skips gracefully when credentials are absent (exit 0) and fails closed
  (exit 1) when required objects are missing.

**No auto-apply.** Migrations are applied manually in the Supabase SQL Editor.
`migration:apply` emits the ordered SQL for convenience but never writes to
the database. The live gate is a read-only check, not an automated writer.

See `docs/auth-setup.md` for the full deployment order and smoke-check procedure.

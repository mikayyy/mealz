# mealz

*less planning. more good food.*

mealz is a mobile-first family meal-planning app that turns weekly constraints into meal ideas, recipes, and a consolidated grocery list.

Current stack: Vercel, OpenAI Responses API, Supabase, and GitHub.

## Current release

**v0.23.2** (release candidate; unreleased) — Two phones can shop one list, and Mealz opens faster.

- Grocery checks, edits and "make again" no longer need the week's exact revision, so household members don't block each other. Whole-week saves keep conflict protection. Needs migration `20261208150000_item_level_grocery_mutations.sql` (apply before or after deploying; either order is safe).
- A returning visit shows the last dashboard at once while start-up calls run side by side.

Also live: **v0.23.1** (deployed 2026-12-08) — Grocery list follows how the household shops.

- Keeps water, ice, salt and pepper on recipes only, and moves pantry staples (baking basics, butter, soy sauce, vinegar, oils, spices) into Sundries.
- Merges arbitrary recipe variants and synonyms into one product, picks one option from "X or Y" lines, and reads past commas ("Boneless, skinless chicken thighs").
- Rolls recipe amounts into store packages: cans, cartons, bags, bunches and heads; whole items round up.

Rules: [grocery list rules](docs/grocery-list-rules.md).

Also live: **v0.23.0** (deployed 2026-12-08) — transactional week saves with conflict detection and safe retries, and generation bounded to a 50-second budget. Its migration (`weekly_plans.revision`, `mealz_save_week`) is applied in production.

See [CHANGELOG.md](CHANGELOG.md) for the complete version history.

Local acceptance and repeatable verification commands: [v0.23.0 local acceptance](docs/release-v0.23.0-local-acceptance.md).

Full local account and database setup: [Docker/Supabase startup, sign-in and shutdown](docs/local-supabase.md).

## Changelog (recent)

### v0.23.1 — grocery list cleanup (deployed 2026-12-08)
- Recipe-only water, salt and pepper; expanded Sundries; variant, synonym and "or" handling; store-package rounding.

### v0.23.0 — reliable week planning (deployed 2026-12-08)
- Transactional week saves, revision conflicts, draft retry/recovery and bounded generation.

### v0.22.0 — grocery sundries (deployed 2026-09-25)
- Adds weekly purchase intent and an accessible Sundries disclosure with a saved, checkable "buy" state.
- Adds an idempotent active-plan salt/pepper backfill and household-scoped regression coverage.
- Applied and verified the v0.22.0 database migration before deploying the application.

### v0.21.2 — grocery consolidation repair
- Repairs legacy generated grocery rows once, then persists the consolidated list.
- Combines compatible preparation and produce-size variants while preserving recipe-specific wording.
- Preserves manual items, edits, deletion markers, and checked state during repair.
- Adds regression coverage for legacy rows and reload behavior.

### v0.21.0 — consolidated, editable grocery lists
- Combines equivalent ingredients across recipes using deterministic shopping names and compatible unit conversions while preserving recipe-specific ingredient wording.
- Makes saved grocery rows authoritative, with household-scoped add, edit, delete, and check-off controls.
- Preserves manual items, household edits, checked state, and deletion choices when a weekly plan is rebuilt.
- Recorded and verified production migration `20260921212102_editable_groceries_v0210`.

### v0.20.2 — Supabase hardening
- Removed anonymous table privileges and narrowed authenticated access to the CRUD operations mealz uses.
- Optimized all eight household RLS policies so `auth.uid()` is evaluated once per statement.
- Added covering indexes for the two foreign keys identified by the Supabase performance advisor.
- Added automatic trusted-device cleanup when an Auth user is deleted.
- Added generated production database types as a checked, server-side contract.
- Added executable regression coverage for privileges, household isolation, policy shape, indexes, migration idempotence, and trusted-device cleanup.
- Recorded and verified production migration `20260921194345_supabase_hardening_v0202`.

### v0.21.1 — stabilization
- Fixed the stylized wordmark z so its cut-detail rendering remains visible across browsers.
- Fixed the `/api/plan` Vercel invocation failure caused by incompatible module initialization.
- Stopped transient cloud sync errors from persisting after successful recovery or returning after reload.
- Added regression coverage for wordmark rendering, server runtime compatibility, and sync recovery.

### v0.21.0 — consolidated, editable grocery lists
- Combines equivalent ingredients across recipes using deterministic shopping names and compatible unit conversions while preserving recipe-specific ingredient wording.
- Makes saved grocery rows authoritative, with household-scoped add, edit, delete, and check-off controls.
- Preserves manual items, household edits, checked state, and deletion choices when a weekly plan is rebuilt.
- Recorded and verified production migration `20260921212102_editable_groceries_v0210`.

### v0.20.2 — Supabase hardening
- Removed anonymous table privileges and narrowed authenticated access to the CRUD operations mealz uses.
- Optimized all eight household RLS policies so `auth.uid()` is evaluated once per statement.
- Added covering indexes for the two foreign keys identified by the Supabase performance advisor.
- Added automatic trusted-device cleanup when an Auth user is deleted.
- Added generated production database types as a checked, server-side contract.
- Added executable regression coverage for privileges, household isolation, policy shape, indexes, migration idempotence, and trusted-device cleanup.
- Recorded and verified production migration `20260921194345_supabase_hardening_v0202`.

### v0.20.1 — type-safety foundation
- Added a documented v0.20 JavaScript, API, browser-global, test, and Vercel migration baseline.
- Added pinned TypeScript and Node 22 type dependencies without renaming runtime files or introducing a frontend build step.
- Added non-emitting JavaScript type checking as the first GitHub Actions gate before unit and browser tests.
- Recorded the initial 377-error compiler baseline and limited temporary suppression to seven heavily coupled browser-global files.
- Added shared domain contracts and JSDoc coverage for AI schemas, validation, deterministic meal/shopping logic, telemetry, rate limiting, and Profile helpers.
- Preserved the existing ordered-script, UMD/CommonJS, Supabase authorization, Vercel, and product behavior.
- No database migration or production configuration changes required.

### v0.20.0 — trusted-device quick login
- Added a remembered-account picker that lists only accounts previously authenticated on the current browser; mealz never exposes a global user directory.
- Added optional 4-digit quick login after a full Supabase sign-in. The PIN is paired with a 256-bit random device token, hashed server-side with scrypt, and unlock attempts are limited to five per minute.
- Quick login issues a fresh Supabase session through an admin-generated token hash. The device token and PIN are not stored as reusable Supabase sessions. After a successful unlock the Supabase client (configured with `persistSession: true` and `autoRefreshToken: true`) persists and auto-refreshes a normal session in browser storage.
- Added account controls to set up, update, or revoke quick login on the current browser, plus an "add another person" path for additional remembered accounts.
- Sensitive password changes require full password confirmation after a quick-login unlock.
- Added trusted-device security/browser regression coverage.
- **Before deploying:** apply `migrations/2026-09-21_trusted_device_login.sql` in Supabase.

Older entries (v0.19.0 and earlier) are in [CHANGELOG.md](CHANGELOG.md).

## Current product model

A mealz week runs Monday through Sunday. The core flow is:

`weekly constraints → meal ideas → user selects → recipes → grocery list → shopping → cooking`

The app currently supports profile preferences, weekly planning, prepared ideas, recipe generation, meal swapping, grocery tracking, history, and week-first navigation.

## Environment

Server-side environment variables used by mealz include:

- `OPENAI_API_KEY`
- optional `OPENAI_MODEL` (defaults to `gpt-5.6-luna`)
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `SUPABASE_PUBLISHABLE_KEY` for browser auth and RLS-backed user data access
- `CRON_SECRET` for scheduled idea preparation

Never place secret API keys in browser code or commit them to GitHub.

## Current architecture note

Authentication is user-specific and meal data belongs to households. v0.17.0 requires the household and account-security migrations and fails closed when authenticated access is unavailable. Browser data requests use the user's token and household-membership RLS. Only authenticated household management RPCs and the secret-protected Friday job use server-level database access. Quick login uses a service-level key (`SUPABASE_SECRET_KEY`) only to issue the admin-generated magic-link token during unlock; all subsequent requests use the resulting user session token. See `docs/auth-setup.md` for deployment prerequisites and test commands.

## Future roadmap notes

- **Shipped in v0.22.0:** grocery Sundries with week-specific purchase intent. See the [implementation plan](docs/sundries-section-plan.md).
- **Admin dashboard:** owner-only operational view. Initial scope is seeing who has signed up; later versions may add debugging, account status, delivery/AI diagnostics, and other support tooling.
- **Roadmap:** see [docs/roadmap.md](docs/roadmap.md) for planned product work and operating priorities.

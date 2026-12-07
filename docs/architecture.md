# Architecture

## Layers

```
app/                 Next.js App Router pages and API routes (server components by default)
components/          UI: shell, crate (WebGL + CSS), turntable, deck, release, collection, ui
features/            Pure domain logic, no I/O
  discovery/         pipeline (dedupe → classify → score → publish), Europe/London weeks
  metadata/          extraction from posts, normalisation, genre taxonomy, classification
  ranking/           Release Discovery Score (cr4tes-rds-1.0.0)
  matching/          provider matching confidence model (cr4tes-match-1.0.0)
  playlists/         candidate generation and idempotent export orchestration
  collections/       save/remove mutations, partial status, queries, CSV/JSON export
  ingestion/         adapter runner (per-source isolation) and the demo ingestion run
providers/
  sources/           source adapters: rss, atom, website_jsonld, newsletter, csv, manual, product_feed, instagram_graph
  spotify/           PKCE helpers and the Spotify Web API client (refresh, retry, rate limits)
lib/
  config/env.ts      server config, feature flags, integration status (single source of truth)
  database/          CatalogRepository contract; Demo (fixture JSON) and Supabase implementations
  offline/           Dexie (IndexedDB) schema and the outbox replay
  playback/          HTMLAudioElement engine (the only audio source)
  turntable/         geometry: RPM ↔ angular velocity, motor spin-up/brake, tonearm calibration
  security/          token encryption, SSRF-safe fetch, HTML sanitising, cron secret check
stores/              Zustand: crate positions, playback, collection, settings
types/               Zod domain schemas (domain.ts) and view models (view.ts)
supabase/migrations  Postgres schema, RLS, job-queue procedures
scripts/             demo world generator, audio synthesiser, icon renderer, demo ingestion
fixtures/            demo world (labelled truth), generated catalogue, matching cases
```

## Data flow

**Demo mode.** `scripts/generate-demo.ts` writes a fictional world: shops, posts as RSS/JSON-LD/newsletter/CSV fixtures, and labelled truth. It then runs those fixtures through the **production adapters and pipeline** (`features/ingestion/demo-run.ts` → `runPipeline`) and writes `fixtures/generated/demo-catalog.json`. At runtime `DemoCatalogRepository` reads that file. The demo crate is therefore real pipeline output, not hand-written data. The pipeline integration test checks it against the labelled truth.

**Live mode.** `getCatalogRepository()` returns `SupabaseCatalogRepository` and never falls back to demo data. Reads go through Postgres with RLS, using the publishable key. Writes come only from the live ingestion worker:

- `features/ingestion/live-worker.ts` orchestrates a run against a store port. `features/ingestion/live-plan.ts` holds the pure week and schedule rules.
- `lib/database/ingestion-store.ts` is the store: Postgres over `DATABASE_URL`, which bypasses RLS and is server-only.
- `lib/ingestion/live-run.ts` composes the job queue, run lock and per-source fetchers.

Catalogue UUIDs are derived from the pipeline's deterministic keys (`lib/database/ids.ts`), so every write is an idempotent upsert. See [discovery-operations.md](discovery-operations.md#live-ingestion-worker).

**Collections.** `stores/collection.ts` applies mutations optimistically using `features/collections/logic.ts`, writes through to IndexedDB, and in account mode queues an outbox entry. A single-flight `hydrate()` is awaited by every mutation, so a concurrent load cannot overwrite a fresh change. `pendingWrites` lets the UI and the e2e tests wait for durability.

**Simulated services (demo mode only).** `getSimulation()` (`lib/config/env.ts`) enables browser-only stand-ins for the integrations that aren't configured: a demo account with outbox sync, a music service for matching and export, and admin actions.
- State lives in `stores/simulation.ts` (localStorage).
- The simulated catalogue and export port are in `providers/simulated/music-service.ts`; the production matching and export logic runs against them.
- The UI is in `components/simulation/`, and every simulated surface shows a "Simulated" badge.
- Live mode disables all of it. See [demo.md](demo.md).
- `standalone/` plus `scripts/build-standalone.ts` produce a serverless copy of demo mode from the same components. Shared screens such as `components/admin/AdminScreens.tsx`, `ArchiveList`, `ReleasePage` and `SettingsScreen` take their data as props, so both the Next pages and the standalone build render them.

## Rendering

**Crate.** Both renderers share `components/crate/physics.ts` (`sleevePose`) and `useCrateMotion` (a spring controller fed by sideways drags and swipes, sideways wheel movement and keys; a swipe must travel 60% of the screen's width (`SWIPE_SCREEN_FRACTION`), capped at the crate's width, to move a record, and vertical swipes are left to the page so they scroll it).
- `Crate3D` (R3F) uses `frameloop="demand"` and renders detailed textures only within ±10 sleeves of the active one.
- `CrateCss` uses CSS 3D transforms and is used when WebGL is unavailable, the context is lost (`onFailure`), or quality is set to low.
- A hidden `role="listbox"` list mirrors every release for assistive technology.
- The browsing position lives in `stores/crate.ts`, keyed per crate and filter.

**Turntable.** An SVG/CSS deck with compositor layers (platter, vinyl, label, strobe, tonearm).
- A `requestAnimationFrame` loop reads `audio.currentTime` and the motor state from `lib/turntable/geometry.ts`.
- Angular velocity = 360 / (60 / RPM) × (1 + pitch/100), so 33⅓ RPM is 200°/s.
- The tonearm angle maps linearly from playback progress to the calibrated lead-in → run-out arc.
- `window.__CR4TES_DECK__` exposes live values for the e2e measurements.
- Under reduced motion, rotation and arm animation are replaced by static state, and every control still works.

## Operating modes and flags

All flags are evaluated on the server in `lib/config/env.ts`. `getIntegrationStatus()` reports each integration honestly, using one of: `active_demo`, `simulated` (demo-only browser stand-ins), `fixture_only`, `awaiting_configuration`, `awaiting_approval`, `disabled_flag`, `disabled_policy`, `unavailable`, `verified_live`. Nothing reports `verified_live` unless it has actually been verified against the live service.

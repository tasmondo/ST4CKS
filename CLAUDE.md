# CR4TES: notes for coding agents

Next.js 16 App Router + React 19 + TypeScript (strict), Tailwind 4, R3F / Three.js, Zustand, TanStack Query, Zod, Dexie, Supabase. See `docs/architecture.md`.

## Commands

- `npm run dev`: port 3000. `npm run build && npm start`: production.
- `npm run lint` (must have 0 errors), `npm run typecheck`, `npm test` (Vitest).
- `npm run test:e2e`: needs a fresh `npm run build`. Before rebuilding, kill stale servers (`pkill -f next-server`), or the e2e run hits an old build.
- `npm run test:sql`: real migrations against a throwaway Postgres (`PGHOST` / `PGPORT` / `PGUSER`).
- `npm run test:db`: live ingestion worker against a throwaway Postgres (`CR4TES_TEST_DATABASE_URL`, an admin URL on a disposable server; the test creates and drops databases). Skipped in `npm test` without it.
- `npm run ingest:live`: one live ingestion job (needs `ENABLE_LIVE_INGESTION=true`, `DATABASE_URL`).
- `npm run demo:standalone`, then `npm run test:standalone`: serverless demo build in `dist/standalone/`. Screens shared with it take data as props; keep server-only code out of them.
- `npm run demo:generate`: after changing the demo world, adapters, extraction, scoring or the pipeline, regenerate `fixtures/generated/demo-catalog.json`, then rerun the pipeline test. Matching fixtures: `npm run demo:matching`.

## Rules

- **Honesty about integrations.** Never present demo or simulated data as live. Integration state comes only from `getIntegrationStatus()` in `lib/config/env.ts`. Don't add `verified_live` without real verification.
- **Simulated services** (`docs/demo.md`) are gated by `getSimulation()`, which is all-off in live mode. They run only in the browser and call nothing external. Outside Settings, the only demo labelling is the header's "Demo" badge, which links to the demo section of Settings (`DemoSection`). Settings lists every simulated service, marks it with `SimulatedBadge`, and keeps the full disclosure; an e2e test checks that no other page says "demo", "simulated" or "fictional". Don't change the real integrations' states to make a simulation look live.
- **Secrets.** Server-only env vars are read only in modules that `import "server-only"`. Never prefix a secret with `NEXT_PUBLIC_`. Never log tokens; use `redactSecrets`.
- **Spotify never drives the turntable.** The deck animates only from the HTML media element (`lib/playback/engine.ts`). Keep `ENABLE_SPOTIFY_TURNTABLE_SYNC` false.
- **No scraping or circumvention.** Instagram only via the official Graph API adapter. Fetch live sources only through `safeFetch`.
- **Domain logic stays pure** in `features/*` (no I/O). Adapters live in `providers/*`, persistence in `lib/database/*`.
- **Repositories:** add any new read to the `CatalogRepository` contract, and implement it in both the Demo and Supabase repositories. Live mode never falls back to demo data.
- **Turntable:** speed = 360 / (60 / RPM) × (1 + pitch/100) °/s. Pitch reset must land on exactly 0. The tonearm must never cover start/stop. No manufacturer branding and no "MOTOR CONTROL" text (a unit test enforces this).
- **Crate:** both renderers share `physics.ts` / `useCrateMotion`. Keep the CSS fallback functionally complete (e2e test 33).
- **Collections:** mutate only through `useCollection().mutate`, which awaits hydration and tracks `pendingWrites`.
- **Live worker:** keep `runPipeline` pure. Write pipeline output only through `PostgresIngestionStore.persist` (one transaction, idempotent upserts keyed by `toUuid(pipeline key)`).
- **Database:** new tables need RLS and policies in a new migration (never edit an applied one), plus a case in `tests/sql/rls.test.sql`.
- **Tests:** tag tests with spec IDs (DISC / SP / UI / UX / COL) only when the test truly checks that criterion (see `docs/testing.md`).
- **Commits:** keep them focused, and never commit `.env*` or generated `test-results/`.

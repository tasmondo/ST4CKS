# Testing

| Suite | Command | Scope |
| --- | --- | --- |
| Unit + integration | `npm test` | Vitest + React Testing Library (jsdom). Pipeline benchmark, scoring, weeks/DST, matching, PKCE/tokens/export, collections, security, components |
| Live worker on Postgres | `CR4TES_TEST_DATABASE_URL=postgres://… npm run test:db` | `tests/integration/live-worker.pg.test.ts` runs the worker against a fresh database built from the real migrations, with the fictional demo shops and sources loaded as live rows and the fixture fetcher standing in for HTTP. It creates and drops databases, so use a disposable server only. Skipped in `npm test` when the variable is unset. |
| SQL / RLS | `npm run test:sql` | The real `supabase/migrations/*.sql` applied to a throwaway Postgres (with `tests/sql/supabase-shim.sql` standing in for Supabase's `auth` schema and roles), then `tests/sql/rls.test.sql` |
| End-to-end | `npm run build && npm run test:e2e` | Playwright on Chromium (SwiftShader WebGL) against `next start` on port 3100, with axe-core. Screenshots go to `test-results/journey/` and `test-results/demo/` |
| Standalone demo | `npm run demo:standalone && npm run test:standalone` | Playwright against `dist/standalone/` served as plain static files: every hash-routed view, playback, demo account, export, and ingestion run in the browser |
| Static | `npm run lint && npm run typecheck` | ESLint (0 errors) and `tsc --noEmit` |

Running the SQL suite locally:

```bash
PGHOST=/path/to/socket PGPORT=5432 PGUSER=postgres npm run test:sql
```

## Latest results (2026-12-05, this environment)

- Vitest (`npm test`): **151 passed, 7 skipped** in 15 files. The 7 skipped are the Postgres worker tests, which need a database URL.
- Live worker on Postgres (`npm run test:db`, PostgreSQL 16): **7 / 7 passed**.
  - The worker ran week by week through W47–W49 and published each closed week exactly once.
  - The published crates match the demo pipeline's crates release for release.
  - A failing source was isolated, and a re-run left every row count unchanged.
  - Validators, health and run history were recorded.
  - Anonymous users read published data through RLS.
  - The job queue enforced one job per slot, and the run lock admitted one worker at a time.
- Playwright: **12 / 12 passed** (full journey, mobile, reduced motion, no-WebGL fallback, the cyclic crate with PLAY, crate swipes with mouse and touch (only sideways swipes of 60% of the screen's width, capped at the crate's width, move records; vertical swipes scroll the page), record removal, axe on 10 screens including `/demo` (which redirects to Settings) and `/auth`, security, and the three demo tests in `tests/e2e/demo.spec.ts`, one of which checks that no page outside Settings says "demo", "simulated" or "fictional").
- SQL/RLS: **11 / 11 checks passed** on PostgreSQL 16.
- Standalone demo (`npm run test:standalone`): **2 / 2 passed** against `dist/standalone/` served as static files.
- Lint: 0 errors (15 warnings). Typecheck: clean.

## Requirement mapping

### Discovery (§114): `tests/integration/pipeline.test.ts`, `tests/unit/week.test.ts`, `tests/unit/discovery-rules.test.ts`

DISC-01 to DISC-12 are all tagged and passing. The live worker test also exercises DISC-02, DISC-10 and DISC-11 against real Postgres.
- Precision **98.8%** (DISC-03, ≥ 90%), recall **94.0%** (DISC-04, ≥ 85%), dedup precision **100%** (DISC-05, ≥ 95%), measured against the independently labelled demo truth.
- DISC-09 asserts the 167-hour (March) and 169-hour (October) Europe/London weeks.

### Simulated demo (`docs/demo.md`): `tests/unit/simulation.test.ts`, `tests/e2e/demo.spec.ts`

These cover simulated behaviour, not a real integration, so they carry no spec IDs. The unit tests check:
- the simulated catalogue is deterministic;
- the real matching model never auto-matches a different version or a missing track;
- export, idempotent re-export and the refusal to overwrite an edited playlist;
- that simulations are off in live mode;
- that the demo ingest route honours source toggles and persists nothing.

The e2e test walks the whole flow: demo account, sync, consent, export, re-export, edit, admin actions and reset.

### Spotify (§115): `tests/unit/spotify.test.ts`, `tests/unit/spotify-session.test.ts`

SP-01 to SP-10 are tagged and passing **against simulated Spotify responses**. The live acceptance criteria haven't been run: there are no credentials, and the spec allows deferral ("Apply live-service acceptance criteria only when the necessary access is available").

### Crate and turntable (§116)

| ID | Where | How |
| --- | --- | --- |
| UI-01 stable order | e2e journey step 3 | Keyboard, buttons and Home move `data-active-index` deterministically (swipes queue during the pause after a swipe) |
| UI-02 pointer/touch | e2e journey (crate swipes) | Mouse and touch: a sideways swipe of 60% of the screen's width (capped at the crate's width) moves exactly one record, a shorter one settles back, and a vertical swipe scrolls the page without moving records |
| UI-03 selection loads correct release/recording | e2e steps 4–8 | Inspector title and deck track match the selected record |
| UI-04 no visible clipping | screenshots | Manual review of `test-results/journey/*.png` (not automated) |
| UI-05 start/stop controls real demo audio | unit components + e2e step 8 | Disabled without playable audio; once started, the playback position advances |
| UI-06 RPM within 2% | unit turntable + e2e step 9 | Measured 200°/s at 33⅓ |
| UI-07 / UI-08 label and strobe rotate | e2e step 10 | Label and strobe layers carry the platter's rotation transform |
| UI-09 stylus moves inward | unit turntable + e2e step 11 | |
| UI-10 seek moves the tonearm | unit turntable + e2e steps 19–20 | |
| UI-11 pause state | e2e steps 12–13 | Velocity 0, arm lifted, angle held |
| UI-12 exact pitch reset | unit components / turntable + e2e steps 17–18 | |
| UI-13 record removal | e2e "record removal" | |
| UI-14 reduced motion | e2e test 32 | Full motion is the default; the test chooses "Reduce motion" in Settings |
| UI-15 no WebGL | e2e test 33 | CSS renderer: browse, inspect, position restore |

### Visual (§117)

- UX-07 to UX-12 are unit-tested on calibrated geometry and controls.
- UX-03 (position preserved) is e2e step 22. UX-14 and UX-15 are e2e tests 33 and 32. UX-13 is covered by [assets.md](assets.md): every asset is original.
- **UX-01, UX-02, UX-04, UX-05 and UX-06 are judged from screenshots, not by assertions.** As the spec says, passing DOM tests are not enough evidence of photorealistic quality. Screenshots of the WebGL crate, the CSS crate, the deck, the inspector and mobile were reviewed during development. The visual quality is credible but clearly stylised, not photorealistic.

### Collections (§118)

- COL-01 to COL-05, COL-07 and COL-08: `tests/unit/collections.test.ts`. COL-05 is also covered by e2e steps 26–27 (reload).
- COL-06 (cross-account isolation) and COL-09 (account deletion): `tests/sql/rls.test.sql`.

### Security (§119)

| Check | Where |
| --- | --- |
| No privileged secrets in frontend bundles | e2e security |
| Unauthenticated users can't reach protected routes | e2e security (cron 401, export 503) |
| RLS prevents cross-account access | SQL |
| Unauthorised users can't perform admin actions | SQL (role escalation, job procedures, unpublished crates); `/admin` is read-only in demo |
| OAuth callback rejects invalid state | e2e security |
| Ingestion rejects disallowed destinations | unit security (SSRF, DNS rebinding, redirects, size) |
| Untrusted HTML/XML can't execute | unit security (sanitiser, XXE rejection, JSON-LD as data) |
| Credentials excluded from logs | unit security (`redactSecrets`) |
| Account disconnection | unit `spotify-session` (SP-03) |
| Account deletion | SQL (COL-09) |

## Known gaps

- `SupabaseCatalogRepository` (the app-side PostgREST queries) hasn't run against a live Supabase project. The schema, policies and worker writes are tested; the TypeScript read queries are not.
- The live worker hasn't run against real shop sources. One CLI run used the real HTTP path, where an off-allowlist host was refused and a `.invalid` host failed DNS.
- Cross-browser e2e runs on Chromium only.
- Only axe's serious and critical violations fail the build. A full manual WCAG 2.2 audit with a screen reader hasn't been done.

# CR4TES

A DJ-focused music-discovery and vinyl-collecting PWA. Each week CR4TES gathers new-release announcements from independent record shops and publishes them as a **weekly crate**. You browse it as a physical stack of sleeves, inspect each record front and back, cue tracks on a calibrated turntable, and save tracks or whole releases to your collection.

> **Runs with no credentials.** Out of the box CR4TES is in **Demo mode**. Every shop, label, artist, release, sleeve and audio clip is **fictional and generated for this project**. The UI labels demo content as demo content and never presents simulated responses as live integrations.

## Quick start

Requires Node 22+.

```bash
npm install
npm run dev            # http://127.0.0.1:3000
```

Production build:

```bash
npm run build && npm start
```

## Operating modes

| Mode | How to enable | What it does |
| --- | --- | --- |
| **Demo** (default) | nothing to configure | Demo shops, the 3-week archive (2026-W47 to W49) and 17 playable original tracks, including one for each of the first ten records in the current crate. Collections stay in the browser (IndexedDB). Accounts, the music-service export and admin actions are **simulated** in the browser. The header's "Demo" badge leads to Settings, which lists what is simulated and has a guided tour; no other page carries demo labelling. See [docs/demo.md](docs/demo.md). |
| **Live Discovery** | `CR4TES_MODE=live`, Supabase keys, `DATABASE_URL`, `ENABLE_LIVE_INGESTION=true`, `CRON_INTERNAL_SECRET`, plus permitted source rows | The live ingestion worker retrieves enabled, permitted sources through the SSRF-guarded fetcher. Supported sources: RSS/Atom, JSON-LD pages, newsletters, CSV and product feeds, and Instagram only through the official Graph API (with `ENABLE_META_INGESTION` and Meta credentials). The worker stores posts, runs the pipeline, writes the catalogue, scores and review items to Postgres, and publishes each closed week's crate after Monday 09:00 London time. Run it from `/api/cron/ingest` or `npm run ingest:live`. **Tested against Postgres with fixture sources; not yet run against real shop sources.** See [docs/discovery-operations.md](docs/discovery-operations.md). |
| **Connected Playback** | Spotify app credentials, `TOKEN_ENCRYPTION_KEY`, `ENABLE_SPOTIFY_MATCHING` / `ENABLE_SPOTIFY_EXPORT` | Matches tracks to Spotify and exports "CR4TES — Weekly Digs — [range]" playlists to your account. Spotify never drives the turntable (`ENABLE_SPOTIFY_TURNTABLE_SYNC` stays `false`). |

Every setting is listed in [`.env.example`](.env.example). Copy it to `.env.local`. Server secrets have no `NEXT_PUBLIC_` prefix and never reach the browser; an e2e test checks the client bundles for them.

## Features

- **Weekly crate:** releases scored by the Release Discovery Score (recency 30, consensus 25, editorial 20, genre 15, metadata 10) with a threshold of 55 and at most 40 per crate. Weeks run Monday to Monday in Europe/London time.
- **Crate browser:**
  - WebGL (Three.js / R3F) stack of sleeves with sideways swipe, wheel and keyboard browsing. Swiping up and down scrolls the page; records respond only to left and right swipes, and a swipe has to travel 60% of the screen's width, capped at the crate's width, to move one. The crate is cyclic: each swiped record is lifted out and dropped in at the back, one record per swipe with a brief pause between swipes.
  - ↑ PREV, ↓ NEXT, ⊕ INFO (the record inspector) and ▷ PLAY (puts the front record's first playable track on the deck) below the crate.
  - CSS 3D fallback for no WebGL, lost context or low quality settings.
  - Hidden list for screen readers.
  - Your position is restored after you inspect a record.
- **Record inspector:** front and back sleeve flip, tracklist, evidence (which shops posted it and when), save controls.
- **Turntable:**
  - 33⅓ RPM (1.8 s per revolution); motor start-up and brake. Start/Stop also lowers and lifts the tonearm.
  - Pitch −8 to +8 with an exact reset to 0; visual RPM = base × (1 + pitch/100). Varispeed (on by default, in Settings) applies the pitch to the demo audio too.
  - Strobe ring, rotating centre label, and a tonearm that follows playback progress, with seek.
  - Audio comes only from the HTML media element playing demo or permitted preview files.
- **Collections:** save tracks or releases with partial status ("2 of 4 tracks saved"); search, filter and sort; CSV and JSON export (CSV is safe against formula injection). Works offline, with an outbox that syncs to your account when you're signed in.
- **Playlist candidates:** 30–60 tracks per week, at most 2 per release and 3 per artist.
- **Admin** (`/admin`): sources, ingestion runs, review queue, duplicate inspection, matching evaluation, publishing and health. In Demo mode, actions are simulated and stored only in the browser.
- **PWA:** installable, with an offline app shell; demo audio is cached after first play.
- **Accessibility:** WCAG 2.2 AA target, full keyboard control, reduced-motion mode, visible focus. axe-core is run in e2e.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` / `build` / `start` | Develop, build, serve |
| `npm run lint` / `typecheck` | ESLint, `tsc --noEmit` |
| `npm test` | Vitest unit and integration (pipeline benchmark, matching fixtures, collections, Spotify, security) |
| `npm run test:e2e` | Playwright journey, mobile, reduced motion, no-WebGL fallback, axe and security (runs `next start` on port 3100; build first) |
| `npm run test:db` | Live ingestion worker against a throwaway Postgres with the real migrations (needs `CR4TES_TEST_DATABASE_URL`; skipped in `npm test` without it) |
| `npm run ingest:live` | Run one live ingestion job from the command line (`-- --force` to retrieve every enabled source now) |
| `npm run test:sql` | Applies the real Supabase migrations to a throwaway Postgres and runs RLS tests (needs `PGHOST` / `PGPORT` / `PGUSER`) |
| `npm run demo:generate` | Regenerates the demo world, then runs it through the **real** adapters and pipeline into `fixtures/generated/demo-catalog.json` |
| `npm run demo:audio` / `demo:icons` | Regenerates the original synthesised audio and the PWA icons |
| `npm run demo:standalone` | Builds `dist/standalone/`: the demo as static files that run entirely in the browser, with no server ([docs/demo.md](docs/demo.md#standalone-build-no-server)). Test it with `npm run test:standalone` |
| `npm run demo:matching` | Regenerates the 32 simulated matching cases (`fixtures/matching/cases.json`) |

## Documentation

- [docs/demo.md](docs/demo.md): demo mode, the simulated services and how they are labelled
- [docs/architecture.md](docs/architecture.md): layers, data flow, rendering
- [docs/discovery-operations.md](docs/discovery-operations.md): sources, scoring, weeks, jobs, review
- [docs/spotify.md](docs/spotify.md): OAuth, matching, export, compliance boundaries
- [docs/security.md](docs/security.md): secrets, tokens, RLS, CSP, threat notes
- [docs/testing.md](docs/testing.md): suites, requirement mapping, latest results
- [docs/assets.md](docs/assets.md): provenance of every bundled asset
- [docs/deployment.md](docs/deployment.md): deploying with Supabase, cron, environment

## Not implemented, by design

No unauthorised scraping of social media, no bypassing authentication or anti-bot measures, no Spotify audio downloading, caching or redistribution, and no DRM circumvention. Instagram is supported only through the official Graph API with the account owner's authorisation.

# Demo mode and simulated services

Demo mode (the default, `CR4TES_MODE` unset) runs the whole product with no credentials. Two kinds of content are involved, and the UI keeps them apart.

- **Demonstration data:** fictional shops, posts, releases and original audio. The crates are real output of the production adapters and pipeline (see [architecture.md](architecture.md#data-flow)).
- **Simulated services:** stand-ins for integrations that need accounts or credentials. They run entirely in the browser and send nothing to any external service. The integration list reports them as one separate entry, "Simulated services (demo)", with the state `simulated`. The real integrations keep their honest states, such as "Awaiting configuration".

## Labelling

The header carries one small **Demo** badge on every page. It links to the **Demo mode** section of Settings (`components/simulation/DemoSection.tsx`), which holds the full disclosure: what is fictional, what is simulated, what is never contacted. Settings also shows the integration status list and the simulated music-service card with its **Simulated** badge.

No other page says "demo", "demonstration", "simulated" or "fictional": copy outside Settings describes behaviour plainly instead ("stored only in this browser", "nothing is saved", "No email is sent"). In demo mode the admin health tab points to Settings for the integration status. `tests/e2e/demo.spec.ts` checks the visible text, titles and labels of every main page, the inspector and the export dialog.

The guided checklist of everything to try, with progress tracked in this browser, plus **Reset demo**, is part of that Settings section. `/demo` redirects there.

## What is simulated

`getSimulation()` in `lib/config/env.ts` decides what is simulated. In live mode it always returns all-off.

| Simulation | Active when | Stands in for | Where |
| --- | --- | --- | --- |
| Account and cloud sync | Demo mode and Supabase not configured | CR4TES accounts (Supabase magic-link sign-in) | `/auth`, `/collection` |
| Music service | Demo mode and Spotify not configured | Spotify connection, matching and playlist export | `/settings`, the "Export playlist" button on crate pages |
| Admin actions | Demo mode | Review decisions, source toggles, ingestion runs, publishing | `/admin` |

### Demo account
- Sign-in is two steps, like the real magic link. No email is sent.
- Signing in imports the device collection. After that, every save or removal goes through the **same IndexedDB outbox** a real account uses. `SimulationBridge` then replays the outbox with `flushOutbox` into a browser-only sink, which records the synced operations.
- Signing out keeps the collection on the device.

### Music service
- A consent step lists the scopes the real integration would request (`spotifyScopes`).
- `providers/simulated/music-service.ts` generates a deterministic catalogue from each recording's id:
  - about 74% of recordings have an exact listing, plus a different-version decoy;
  - about 12% have only a listing whose duration differs by 12 s, or that isn't playable in the market (these go to review);
  - about 7% have only a different version (no match);
  - about 7% aren't listed at all.
- The **production** `matchRecording` model and `exportPlaylist` orchestration run unchanged against this catalogue. So you see:
  - auto, review and no-match decisions;
  - the "include review matches" option;
  - unmatched releases staying in the crate;
  - idempotent re-export (`already_exported`);
  - refusal to overwrite a playlist edited in the service (`manually_modified`), after you use "Simulate an edit" in Settings.
- Simulated playlists use `simulated:track:` URIs and live in the browser's simulated library. The real Spotify card stays visible, and stays disabled while Spotify isn't configured.

### Admin actions
- **Review queue:** approve, dismiss or undo, stored in the browser.
- **Sources:** enable or disable toggles, stored in the browser.
- **Run ingestion:** `POST /api/demo/ingest` runs the real adapters and pipeline over the fixture sources with your toggles applied, then returns per-source results and crate sizes. Turning a source off removes its posts from the run.
  - It persists nothing and fetches nothing from the network.
  - It validates its body (`{"enabledOverrides": {"<source id>": boolean}}`) and returns 404 in live mode.
  - Permission status still applies: enabling a denied source doesn't make it retrievable.
- **Publishing:** "Republish" bumps a version counter in the browser. The public crate doesn't change.

## Storage and reset

Simulation state is kept in `localStorage` under `cr4tes.simulation` (`stores/simulation.ts`). The store rehydrates after mount, so server and client renders match. **Reset demo** clears all of the following; display settings are kept:
- that state;
- the device collection;
- the outbox;
- crate positions.

## Standalone build (no server)

`npm run demo:standalone` writes `dist/standalone/`: the same app in demo mode, as static files that run entirely in the browser. It can be opened from any static host, or published as a claude.ai artifact; the artifact needs `-- --google-fonts`, see below.

- **Same components.** `standalone/main.tsx` renders the shared components: crate, inspector, turntable, collection, settings (with the demo section), account, and admin screens. Small shims stand in for `next/link`, `next/navigation` and `next/dynamic`, and hash routing replaces the App Router. App paths map to plain hashes such as `#crate-2026-W48`, `#release-…`, `#admin-runs` and `#preferences` (Settings); the older `#demo-guide` opens Settings too (`standalone/routes.ts`).
- **Precomputed data.** At build time, `scripts/build-standalone.ts` writes `data.json`. It holds the catalogue views from `DemoCatalogRepository`, the admin data (including duplicate cases), and the integration status of a credential-free demo deployment. Every integration env var is cleared before the build, so no developer `.env` values can leak in.
- **Ingestion in the browser.** "Run ingestion" runs the real adapters and pipeline in the page (`features/ingestion/demo-core.ts`) over `fixtures.json`, via an in-memory fixture fetcher. No server route is involved.
- **Fonts.** By default the IBM Plex woff2 files ship with the build, so it makes no outside requests. With `-- --google-fonts`, the same families load from Google Fonts instead, which the claude.ai artifact viewer allows.
- **Storage.** It needs browser storage for saves to persist. If storage is blocked, the simulations still work in memory, and saving a record shows the collection's error message.
- **Tests.** `npm run test:standalone` serves the build as plain static files and checks every view, playback, the simulated flows and in-browser ingestion.

## Limits

- Simulations show product behaviour; they don't verify any integration. Nothing simulated is reported as live.
- The simulated catalogue is generated, so match rates describe the generator, not Spotify's catalogue.
- Admin decisions don't feed back into the published demo crates, which come from the generated catalogue file.

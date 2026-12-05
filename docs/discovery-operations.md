# Discovery operations

## Sources

Each record shop has one or more `discovery_sources`, each with an adapter type and a recorded **permission basis**. The ingestion runner processes only sources whose permission allows it. A failing source is isolated: it is recorded as an errored run and the other sources continue (DISC-11).

| Adapter | Input | Notes |
| --- | --- | --- |
| `rss` / `atom` | Shop feeds | Conditional GET (ETag / Last-Modified) |
| `website_jsonld` | Product pages with schema.org `MusicAlbum` / `Product` JSON-LD | Only URLs on the source's allowlist |
| `newsletter` | Newsletter HTML/text the shop forwards to CR4TES | Sanitised to text before extraction |
| `csv` / `manual` | Shop-submitted CSV (`artist,title,label,catalogue_number,release_date,format,genres,tracks,recommendation_type,url`) | Quoted-field CSV parser |
| `product_feed` | Structured stock feeds | |
| `instagram_graph` | **Official Meta Graph API only**, for professional accounts that have granted access | Returns `blocked` unless `ENABLE_META_INGESTION=true` and credentials are present. No scraping, no login automation. |

Identical source posts are de-duplicated by `sourcePostKey`, which uses the source's external ID, then the canonical URL (query and fragment stripped), then a content hash. Repeated ingestion therefore creates no duplicate records (DISC-02).

Adapters receive a `Fetcher`. Tests and demo mode use the fixture fetcher. `lib/security/ssrf.ts` provides `safeFetch`, which enforces the host allowlist, blocks private and loopback addresses, and limits redirects, timeouts and response size. It is meant to be the live fetcher, but **is not wired in yet** because the live worker doesn't exist.

## Pipeline (`features/discovery/pipeline.ts`)

1. **Extract** artist, title, label, catalogue number, format, date (only with a cue word such as "out", "released" or "street date"), tracklist and genres from each item.
2. **Normalise and cluster** into releases: catalogue number + label is the strongest key, then the artist/title signature. Known conflicting versions (remix, dub, live, instrumental and so on) are never merged automatically (DISC-06).
3. **Classify:** new release, EP/album, single/remix, repress, restock, pre-order, back catalogue, unrelated or unclear. Only the first three are eligible.
4. **Score** each eligible release for the week (Release Discovery Score `cr4tes-rds-1.0.0`):

   | Component | Max | Rule |
   | --- | --- | --- |
   | Recency | 30 | Release date verified to the day: 0–7 days → 30, 8–14 → 22, 15–28 → 12, otherwise ineligible |
   | Consensus | 25 | Independent shop units: 1 → 8, 2 → 16, 3 → 22, 4+ → 25. Repeat posts from one shop count once; group-owned shops count once per group. |
   | Editorial | 20 | Strongest signal: staff recommendation 20, featured new release 12, stock listing 5 |
   | Genre | 15 | Canonical sub-genre 15; alias or top-level genre 12; top-level via alias 8; none → ineligible |
   | Metadata | 10 | 2 per verified field, 1 per single-source field (artist, title, date, label, tracks) |

   A release publishes when it is eligible **and** scores at least **55**. Ties break deterministically, so identical inputs give identical rankings (DISC-08).
5. **Publish** at most **40** releases per crate. Every published release keeps at least one permitted independent-shop evidence record (DISC-07). Republishing replaces the current version atomically (`publish_crate`, a unique partial index on `is_current_version`), so crates are never duplicated (DISC-10).
6. **Playlist candidates:** 30–60 tracks, at most 2 per release and 3 per credited artist, picked round-robin: each release's lead track in crate-rank order, then second picks.
7. **Review queue:** unclear classifications, conflicting dates or statuses, low-confidence clusters and unmatched provider candidates go to `/admin`. Valid releases that match no provider stay in the crate (DISC-12).

## Weeks

Weeks run Monday 00:00 to the next Monday 00:00 in **Europe/London** and are identified by ISO week (`2026-W49`). Boundaries are computed with `Intl` time-zone arithmetic, so DST transitions give 167- or 169-hour weeks correctly (DISC-09). The publication target is the following Monday at 09:00 local time.

## Scheduling

`POST /api/cron/ingest` with `Authorization: Bearer $CRON_INTERNAL_SECRET` (compared in constant time).
- **Demo mode:** a dry run of the fixture pipeline that returns counts and persists nothing.
- **Live mode with the flag off:** `409 disabled_flag`.
- **Live mode with the flag on:** `503 awaiting_configuration`. The persistence worker is not built yet. The Postgres job procedures it would use exist and are service-role only: `claim_jobs` (`SKIP LOCKED` leases), `complete_job`, `fail_job` (with backoff), `publish_crate` and `apply_retention`.

Example Supabase Cron schedule, for when the worker exists: every 3 hours, plus Monday at 08:30 Europe/London for finalisation.

## Demo benchmark (current)

Measured by `tests/integration/pipeline.test.ts` against independently labelled truth in `fixtures/demo/world.json`:

- **Classification precision: 98.8%** (79/80). Threshold: ≥ 90% (DISC-03).
- **Relevant-discovery recall: 94.0%.** Threshold: ≥ 85% (DISC-04).
- **Deduplication precision: 100%** (179/179 merged pairs). Threshold: ≥ 95% (DISC-05).

The demo world deliberately includes represses, restocks, pre-orders, back catalogue, unrelated posts, ambiguous dates, conflicting versions and duplicate re-fetches, so these figures don't come from trivial cases. They describe fictional data, not real shops.

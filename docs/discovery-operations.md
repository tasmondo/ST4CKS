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

Adapters receive a `Fetcher`. Tests and demo mode use the fixture fetcher. Live runs use `createLiveFetcher` (`lib/ingestion/live-fetcher.ts`), which sends every request through `safeFetch`. That enforces:
- the source's `allowed_domains`: an empty list refuses everything;
- refusal of private and loopback addresses after DNS resolution;
- re-validation of each redirect;
- timeout and size limits.

Instagram Graph API requests carry `META_ACCESS_TOKEN` as a bearer header, never in a stored URL. Conditional GET uses the source's stored `etag` / `last_modified`.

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

## Live ingestion worker

### A run

1. **Load** every live shop and source. Only enabled sources of active shops with `permitted` or `permitted_with_conditions` status are retrieved. The rest are still passed to the pipeline, so posts from a source later disabled or denied stop counting.
2. **Retrieve** each source whose `refresh_interval` has elapsed since its last attempt. A stored `retry_after` from a 429 is honoured, even for forced runs. Sources are isolated: a failure becomes an `ingestion_runs` row and the run continues (DISC-11).
3. **Store posts** in `source_posts` with deterministic IDs. Re-fetched or duplicate posts are ignored through unique keys (DISC-02).
   - Content is minimised to title, text (up to 20,000 characters), structured fields and image URLs. Images are never copied.
   - `retain_until` is 180 days after publication; `apply_retention()` then reduces the post to its title.
4. **Plan weeks** (`planWeeks`):
   - The run covers the open week, plus closed weeks from the first unpublished week after the last published one, at most 4 back.
   - Weeks that had already ended when live ingestion first succeeded are never published, so a fresh deployment doesn't publish empty historical crates.
5. **Run the pipeline** on every stored post from the last 120 days. Releases in earlier published crates are passed in as already published, using `releases.pipeline_key`.
6. **Persist in one transaction:**
   - genres, labels, artists, releases, recordings and tracks;
   - evidence, scores, and machine classifications (replaced each run; reviewer decisions are kept);
   - review items, de-duplicated by `dedupe_key`, so resolved items are never reopened.
7. **Publish** each planned closed week once its Monday 09:00 London time has passed: `publish_crate` plus playlist candidates and an `audit_events` row. A week whose computed crate matches the current version isn't republished (DISC-10).

### Running it

- `POST /api/cron/ingest` with `Authorization: Bearer $CRON_INTERNAL_SECRET` (compared in constant time). An optional body of `{"force": true}` retrieves every enabled source now.
  - **Demo mode:** a dry run of the fixture pipeline that persists nothing.
  - **Live mode:** `409 disabled_flag` if the flag is off; `503 awaiting_configuration` without `DATABASE_URL`.
  - Otherwise it enqueues this hour's job (idempotency key `ingest:<UTC hour>`) and claims and runs it. It answers `succeeded` with a report, `idle` if this hour's job already ran, `busy` (202) if another run holds the lock, or `failed` (500, error redacted) with the job left to retry with backoff.
- `npm run ingest:live` (`-- --force`) runs the same job from a shell or scheduled container. Use this if runs approach the route's 60-second limit.
- **Concurrency:** jobs are claimed with `SKIP LOCKED` leases (15 minutes), and the whole run holds a Postgres advisory lock, so two schedulers never ingest at once.
- **Suggested schedule:** hourly. Sources still retrieve only at their own `refresh_interval`, and the Monday 09:00 publication is picked up by the first run after it, so hourly gives at most a one-hour delay.

### Adding a source

There is no admin UI for writing sources yet; use SQL with the service role. Record the permission before enabling a source:

```sql
insert into public.record_shops (name, location, region, website, independence_status, genre_specialisms)
values ('<shop name>', '<town>', '<UK region>', 'https://<shop domain>', 'independent', '{house,techno}')
returning id;

insert into public.discovery_sources (shop_id, adapter_type, endpoint, allowed_domains, permission_status, enabled, refresh_interval)
values ('<shop id>', 'rss', 'https://<shop domain>/feed.xml', '{<shop domain>}', 'permitted', true, interval '6 hours')
returning id;

insert into public.source_permissions (source_id, permission_basis, permitted_uses, review_date)
values ('<source id>', '<e.g. written permission from the shop, date>', '{discovery,attribution}', current_date + 365);
```

### Known limitations

- **Not yet run against real shop sources.** The worker is tested end to end against Postgres with the fictional fixture sources, plus one CLI run through the real HTTP path. In that run, a `.invalid` host failed DNS and an off-allowlist host was refused.
- **Late posts:** a post published inside a week that has already been published doesn't change that week's crate.
- **Edited posts:** a post edited after it was first stored keeps its first stored version, because conflicts are ignored.
- **Release identity:** a release's deterministic ID depends on its first observation in the 120-day window. If that observation leaves the window, a later post can create a second row for the same release, and the "already published" check may miss it. This is rare, because releases older than 28 days aren't eligible anyway.
- **No MusicBrainz enrichment** in the worker yet.
- **`/admin` doesn't show live data yet.** Inspect runs, review items and crates in the database.

## Demo benchmark (current)

Measured by `tests/integration/pipeline.test.ts` against independently labelled truth in `fixtures/demo/world.json`:

- **Classification precision: 98.8%** (79/80). Threshold: ≥ 90% (DISC-03).
- **Relevant-discovery recall: 94.0%.** Threshold: ≥ 85% (DISC-04).
- **Deduplication precision: 100%** (179/179 merged pairs). Threshold: ≥ 95% (DISC-05).

The demo world deliberately includes represses, restocks, pre-orders, back catalogue, unrelated posts, ambiguous dates, conflicting versions and duplicate re-fetches, so these figures don't come from trivial cases. They describe fictional data, not real shops.

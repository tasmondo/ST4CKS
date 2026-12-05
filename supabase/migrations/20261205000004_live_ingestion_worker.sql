-- Support for the live ingestion worker (features/ingestion/live-worker.ts).

-- The pipeline's deterministic release key, so "already published in an
-- earlier crate" can be evaluated across runs (catalogue UUIDs are derived
-- one-way from these keys).
alter table public.releases add column pipeline_key text;
create unique index releases_pipeline_key_uq on public.releases (pipeline_key) where pipeline_key is not null;

-- Honour source rate limits between runs (Retry-After).
alter table public.ingestion_runs add column retry_after timestamptz;
create index ingestion_runs_source_started_idx on public.ingestion_runs (source_id, started_at desc);

-- Re-running the pipeline must not re-open or duplicate review items that an
-- administrator already resolved or dismissed.
alter table public.review_queue add column dedupe_key text;
create unique index review_queue_dedupe_uq on public.review_queue (dedupe_key) where dedupe_key is not null;

-- Posts are read by publication window on every run.
create index source_posts_publication_idx on public.source_posts (publication_date);

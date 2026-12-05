-- CR4TES core schema (spec Part D).
-- Separate entities for artist, recording, release edition, release-track
-- position, shop recommendation, provider match and collection entries.
-- All timestamps are timestamptz (stored UTC).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------
create type public.user_role as enum ('member', 'admin');

create table public.users (
  id uuid primary key default gen_random_uuid(),
  authentication_reference uuid not null unique references auth.users (id) on delete cascade,
  display_name text,
  role public.user_role not null default 'member',
  created_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references public.users (id) on delete cascade,
  genre_preferences text[] not null default '{}',
  preferred_record_shops uuid[] not null default '{}',
  visual_quality text not null default 'auto' check (visual_quality in ('auto', 'high', 'low')),
  reduced_motion text not null default 'system' check (reduced_motion in ('system', 'on', 'off')),
  playlist_opt_in boolean not null default false,
  timezone_display text not null default 'Europe/London',
  updated_at timestamptz not null default now()
);

create table public.provider_connections (
  user_id uuid not null references public.users (id) on delete cascade,
  provider text not null check (provider in ('spotify')),
  provider_account_reference text,
  -- AES-256-GCM ciphertext (iv:tag:data, base64). Never returned to clients.
  encrypted_credentials text,
  granted_scopes text[] not null default '{}',
  token_expiry timestamptz,
  connection_status text not null default 'disconnected' check (connection_status in ('connected', 'expired', 'revoked', 'disconnected', 'error')),
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);

-- ---------------------------------------------------------------------
-- Record shops and sources
-- ---------------------------------------------------------------------
create table public.record_shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text not null,
  region text not null check (region in ('London','South East','South West','East of England','West Midlands','East Midlands','Yorkshire and the Humber','North West','North East','Scotland','Wales','Northern Ireland')),
  website text,
  independence_status text not null default 'independent', -- 'independent' | 'group:<owner>'
  genre_specialisms text[] not null default '{}',
  active_status text not null default 'active' check (active_status in ('active', 'paused', 'retired')),
  origin text not null default 'live' check (origin in ('demo', 'live')),
  created_at timestamptz not null default now()
);

create table public.source_accounts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.record_shops (id) on delete cascade,
  platform text not null,
  account_handle text not null,
  account_url text,
  account_type text,
  unique (platform, account_handle)
);

create table public.discovery_sources (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.record_shops (id) on delete cascade,
  adapter_type text not null check (adapter_type in ('rss','atom','product_feed','website_jsonld','website_rules','instagram_graph','newsletter','manual','csv')),
  endpoint text not null,
  configuration jsonb not null default '{}',
  allowed_domains text[] not null default '{}',
  permission_status text not null default 'unreviewed' check (permission_status in ('unreviewed','permitted','permitted_with_conditions','denied','expired')),
  enabled boolean not null default false,
  refresh_interval interval not null default interval '6 hours',
  operational_status text not null default 'unknown' check (operational_status in ('healthy','degraded','failing','disabled','unknown')),
  last_successful_ingestion timestamptz,
  etag text,
  last_modified text,
  source_quality numeric(3,2) not null default 0.5 check (source_quality between 0 and 1),
  origin text not null default 'live' check (origin in ('demo', 'live')),
  created_at timestamptz not null default now()
);

create table public.source_permissions (
  source_id uuid primary key references public.discovery_sources (id) on delete cascade,
  permission_basis text not null,
  permitted_uses text[] not null default '{}',
  retention_policy text not null default 'minimal',
  review_date date not null,
  reviewed_by uuid references public.users (id)
);

create table public.source_posts (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.discovery_sources (id) on delete cascade,
  external_identifier text,
  canonical_url text,
  publication_date timestamptz not null,
  ingestion_date timestamptz not null default now(),
  permitted_content jsonb not null default '{}', -- minimised: title + short excerpt + structured fields
  content_hash text not null,
  retain_until timestamptz
);
create unique index source_posts_external_uq on public.source_posts (source_id, external_identifier) where external_identifier is not null;
create unique index source_posts_url_uq on public.source_posts (source_id, canonical_url) where external_identifier is null and canonical_url is not null;
create unique index source_posts_hash_uq on public.source_posts (source_id, content_hash);

-- ---------------------------------------------------------------------
-- Independent catalogue
-- ---------------------------------------------------------------------
create table public.artists (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  normalised_name text not null,
  independent_identifiers jsonb not null default '{}'
);
create index artists_norm_idx on public.artists (normalised_name);

create table public.record_labels (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalised_name text not null,
  website text,
  independent_identifiers jsonb not null default '{}',
  label_style jsonb
);
create index labels_norm_idx on public.record_labels (normalised_name);

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('sleeve_front','sleeve_back','centre_label','audio','texture','icon')),
  storage_reference text not null,
  provenance text not null,
  rights text not null,
  permitted_uses text[] not null default '{}',
  origin text not null default 'live' check (origin in ('demo','live')),
  created_at timestamptz not null default now()
);

create table public.releases (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  label_id uuid references public.record_labels (id),
  catalogue_number text,
  barcode text,
  release_date date,
  release_date_precision text not null default 'unknown' check (release_date_precision in ('day','month','year','unknown')),
  release_type text not null default 'unknown' check (release_type in ('single','ep','album','compilation','remix','unknown')),
  edition text,
  format text not null default 'unknown',
  artwork_asset_id uuid references public.media_assets (id),
  back_artwork_asset_id uuid references public.media_assets (id),
  origin text not null default 'live' check (origin in ('demo','live')),
  created_at timestamptz not null default now()
);
create index releases_label_cat_idx on public.releases (label_id, catalogue_number);
create index releases_barcode_idx on public.releases (barcode) where barcode is not null;

create table public.release_artists (
  release_id uuid not null references public.releases (id) on delete cascade,
  artist_id uuid not null references public.artists (id),
  role text not null default 'primary',
  display_order int not null default 0,
  primary key (release_id, artist_id, role)
);

create table public.recordings (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  normalised_title text not null,
  isrc text,
  version text,
  independently_sourced_duration int check (independently_sourced_duration > 0), -- ms
  independent_identifiers jsonb not null default '{}',
  audio_asset_id uuid references public.media_assets (id)
);
create index recordings_isrc_idx on public.recordings (isrc) where isrc is not null;

create table public.recording_artists (
  recording_id uuid not null references public.recordings (id) on delete cascade,
  artist_id uuid not null references public.artists (id),
  role text not null default 'primary',
  display_order int not null default 0,
  primary key (recording_id, artist_id, role)
);

create table public.release_tracks (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references public.releases (id) on delete cascade,
  recording_id uuid not null references public.recordings (id),
  disc_number int not null default 1,
  side text,
  position text not null,
  track_title_override text,
  unique (release_id, disc_number, position)
);

create table public.genres (
  id text primary key,
  name text not null,
  parent_genre_id text references public.genres (id),
  aliases text[] not null default '{}'
);

create table public.release_genres (
  release_id uuid not null references public.releases (id) on delete cascade,
  genre_id text not null references public.genres (id),
  source text not null,
  confidence numeric(3,2) not null default 1,
  primary key (release_id, genre_id, source)
);

-- ---------------------------------------------------------------------
-- Discovery evidence and provenance
-- ---------------------------------------------------------------------
create table public.discovery_evidence (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references public.releases (id) on delete cascade,
  source_post_id uuid not null references public.source_posts (id) on delete cascade,
  shop_id uuid not null references public.record_shops (id),
  recommendation_type text not null check (recommendation_type in ('stock_listing','featured_new_release','staff_recommendation')),
  observed_date timestamptz not null,
  extraction_confidence numeric(3,2) not null,
  unique (source_post_id, shop_id, release_id)
);
create index evidence_observed_idx on public.discovery_evidence (observed_date);

create table public.metadata_evidence (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  field_name text not null,
  independent_source_reference text not null,
  supplied_value text,
  verification_status text not null check (verification_status in ('supplied','inferred','corroborated','conflicting','admin_confirmed')),
  retrieval_date timestamptz not null default now()
);

create table public.release_classifications (
  release_id uuid not null references public.releases (id) on delete cascade,
  discovery_week_id uuid,
  classification text not null check (classification in ('new_release','new_ep_or_album','new_single_or_remix','forthcoming','reissue_or_repress','restock','older_recommendation','unrelated','uncertain')),
  confidence numeric(3,2) not null,
  reason text not null,
  reviewer uuid references public.users (id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Weeks, scores, crates, playlists
-- ---------------------------------------------------------------------
create table public.discovery_weeks (
  id uuid primary key default gen_random_uuid(),
  week_key text not null unique, -- ISO week id e.g. 2026-W49
  start_timestamp timestamptz not null,
  end_timestamp timestamptz not null,
  timezone text not null default 'Europe/London',
  publication_status text not null default 'open' check (publication_status in ('open','finalising','published')),
  unique (start_timestamp, end_timestamp),
  check (end_timestamp > start_timestamp)
);
alter table public.release_classifications add constraint release_classifications_week_fk foreign key (discovery_week_id) references public.discovery_weeks (id);

create table public.release_scores (
  release_id uuid not null references public.releases (id) on delete cascade,
  discovery_week_id uuid not null references public.discovery_weeks (id) on delete cascade,
  component_scores jsonb not null,
  total_score numeric(5,2) not null,
  eligible boolean not null,
  ineligibility_reasons text[] not null default '{}',
  scoring_version text not null,
  primary key (release_id, discovery_week_id, scoring_version)
);

create table public.weekly_crates (
  id uuid primary key default gen_random_uuid(),
  discovery_week_id uuid not null references public.discovery_weeks (id) on delete cascade,
  title text not null,
  version int not null default 1,
  publication_timestamp timestamptz not null default now(),
  is_current_version boolean not null default true,
  stats jsonb not null default '{}',
  unique (discovery_week_id, version)
);
-- Only one current published version per week (republish replaces atomically).
create unique index weekly_crates_one_current on public.weekly_crates (discovery_week_id) where is_current_version;

create table public.crate_items (
  crate_id uuid not null references public.weekly_crates (id) on delete cascade,
  release_id uuid not null references public.releases (id),
  score numeric(5,2) not null,
  display_rank int not null,
  primary key (crate_id, release_id),
  unique (crate_id, display_rank)
);

create table public.weekly_playlist_candidates (
  discovery_week_id uuid not null references public.discovery_weeks (id) on delete cascade,
  recording_id uuid not null references public.recordings (id),
  release_id uuid not null references public.releases (id),
  rank int not null,
  selection_reason text not null,
  primary key (discovery_week_id, recording_id)
);

-- ---------------------------------------------------------------------
-- External catalogue matching (provider data kept separate; expiring)
-- ---------------------------------------------------------------------
create table public.provider_matches (
  id uuid primary key default gen_random_uuid(),
  recording_id uuid not null references public.recordings (id) on delete cascade,
  provider text not null,
  provider_item_reference text not null,
  confidence numeric(5,2) not null,
  confirmation_status text not null check (confirmation_status in ('auto_accepted','needs_review','confirmed','rejected','unmatched')),
  verification_date timestamptz not null default now(),
  retention_expiry timestamptz not null default now() + interval '30 days',
  unique (recording_id, provider)
);

create table public.provider_cache (
  provider text not null,
  cache_key text not null,
  permitted_cached_response jsonb not null,
  expiry_timestamp timestamptz not null,
  primary key (provider, cache_key)
);

create table public.match_reviews (
  id uuid primary key default gen_random_uuid(),
  match_candidate jsonb not null,
  review_status text not null default 'open' check (review_status in ('open','resolved')),
  decision text check (decision in ('accept','reject','correct')),
  reviewer uuid references public.users (id),
  reason text,
  created_at timestamptz not null default now()
);

create table public.user_weekly_playlists (
  user_id uuid not null references public.users (id) on delete cascade,
  week_id uuid not null references public.discovery_weeks (id),
  provider text not null,
  external_playlist_reference text,
  export_status text not null default 'pending' check (export_status in ('pending','creating','created','synchronised','modified_by_user','failed','unknown_outcome')),
  last_synchronisation timestamptz,
  last_known_snapshot text,
  primary key (user_id, provider, week_id)
);

-- ---------------------------------------------------------------------
-- Personal collections
-- ---------------------------------------------------------------------
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  name text not null default 'My crate',
  created_at timestamptz not null default now()
);

create table public.collection_releases (
  collection_id uuid not null references public.collections (id) on delete cascade,
  release_id uuid not null references public.releases (id),
  date_added timestamptz not null default now(),
  release_level_save_status boolean not null default true,
  discovered_in_week_id uuid references public.discovery_weeks (id),
  primary key (collection_id, release_id)
);

create table public.collection_tracks (
  collection_id uuid not null references public.collections (id) on delete cascade,
  release_id uuid not null references public.releases (id),
  recording_id uuid not null references public.recordings (id),
  release_track_id uuid not null references public.release_tracks (id),
  date_added timestamptz not null default now(),
  discovered_in_week_id uuid references public.discovery_weeks (id),
  primary key (collection_id, release_track_id)
);

-- ---------------------------------------------------------------------
-- Operations
-- ---------------------------------------------------------------------
create type public.job_status as enum ('pending','running','succeeded','retrying','failed','cancelled');

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null,
  status public.job_status not null default 'pending',
  priority int not null default 0,
  payload jsonb not null default '{}',
  scheduled_at timestamptz not null default now(),
  attempt_count int not null default 0,
  max_attempts int not null default 5,
  lease_expires_at timestamptz,
  lease_owner text,
  idempotency_key text not null,
  error_summary text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create unique index jobs_idempotency_uq on public.jobs (idempotency_key) where status <> 'cancelled';
create index jobs_due_idx on public.jobs (status, scheduled_at, priority desc);

create table public.ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.discovery_sources (id) on delete cascade,
  job_id uuid references public.jobs (id),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null,
  item_count int not null default 0,
  error_summary text,
  retryable boolean not null default false
);

create table public.review_queue (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('extraction','classification','duplicate','match')),
  source_post_id uuid references public.source_posts (id) on delete set null,
  release_id uuid references public.releases (id) on delete cascade,
  reason text not null,
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  resolution jsonb,
  resolved_by uuid references public.users (id),
  created_at timestamptz not null default now()
);

create table public.audit_events (
  id bigint generated always as identity primary key,
  actor uuid references public.users (id) on delete set null,
  action text not null,
  entity_type text,
  entity_id text,
  -- Never store tokens, credentials or unnecessary personal data here.
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_events_created_idx on public.audit_events (created_at);

create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  description text,
  updated_at timestamptz not null default now()
);
insert into public.feature_flags (key, enabled, description) values
  ('live_ingestion', false, 'Scheduled ingestion from permitted live sources'),
  ('spotify_matching', false, 'Spotify catalogue matching'),
  ('spotify_export', false, 'Spotify weekly playlist export'),
  ('spotify_playback', false, 'Spotify Web Playback SDK'),
  ('spotify_turntable_sync', false, 'Spotify-synchronised turntable animation (policy-gated)'),
  ('meta_ingestion', false, 'Official Meta Graph API ingestion');

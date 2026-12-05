-- CR4TES access control (RLS), helper functions and job queue procedures.

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.current_app_user_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.users where authentication_reference = auth.uid()
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where authentication_reference = auth.uid() and role = 'admin')
$$;

-- Create the app user, preferences and default collection on sign-up.
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  insert into public.users (authentication_reference, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  returning id into uid;
  insert into public.user_preferences (user_id) values (uid);
  insert into public.collections (user_id, name) values (uid, 'My crate');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Users cannot promote themselves: role changes require service role.
create or replace function public.prevent_role_escalation() returns trigger
language plpgsql as $$
begin
  if new.role is distinct from old.role and current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'role changes require the service role';
  end if;
  return new;
end $$;
create trigger users_no_role_escalation before update on public.users
  for each row execute function public.prevent_role_escalation();

-- ---------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'users','user_preferences','provider_connections','record_shops','source_accounts','discovery_sources',
    'source_permissions','source_posts','artists','record_labels','media_assets','releases','release_artists',
    'recordings','recording_artists','release_tracks','genres','release_genres','discovery_evidence',
    'metadata_evidence','release_classifications','discovery_weeks','release_scores','weekly_crates',
    'crate_items','weekly_playlist_candidates','provider_matches','provider_cache','match_reviews',
    'user_weekly_playlists','collections','collection_releases','collection_tracks','jobs','ingestion_runs',
    'review_queue','audit_events','feature_flags']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Public read of published, permitted catalogue data
-- ---------------------------------------------------------------------
create policy "catalogue readable" on public.artists for select using (true);
create policy "labels readable" on public.record_labels for select using (true);
create policy "releases readable" on public.releases for select using (true);
create policy "release artists readable" on public.release_artists for select using (true);
create policy "recordings readable" on public.recordings for select using (true);
create policy "recording artists readable" on public.recording_artists for select using (true);
create policy "release tracks readable" on public.release_tracks for select using (true);
create policy "genres readable" on public.genres for select using (true);
create policy "release genres readable" on public.release_genres for select using (true);
create policy "shops readable" on public.record_shops for select using (active_status <> 'retired' or public.is_admin());
create policy "weeks readable" on public.discovery_weeks for select using (true);
create policy "published crates readable" on public.weekly_crates for select using (
  exists (select 1 from public.discovery_weeks w where w.id = discovery_week_id and w.publication_status = 'published') or public.is_admin()
);
create policy "crate items readable" on public.crate_items for select using (
  exists (select 1 from public.weekly_crates c join public.discovery_weeks w on w.id = c.discovery_week_id where c.id = crate_id and (w.publication_status = 'published' or public.is_admin()))
);
create policy "playlist candidates readable" on public.weekly_playlist_candidates for select using (true);
create policy "evidence readable" on public.discovery_evidence for select using (true);
-- Source posts: only minimised permitted content, readable for attribution.
create policy "source posts readable" on public.source_posts for select using (true);
create policy "assets readable" on public.media_assets for select using (true);
create policy "scores readable" on public.release_scores for select using (true);

-- ---------------------------------------------------------------------
-- Admin-only operational data
-- ---------------------------------------------------------------------
create policy "admin sources" on public.discovery_sources for all using (public.is_admin()) with check (public.is_admin());
create policy "admin source accounts" on public.source_accounts for all using (public.is_admin()) with check (public.is_admin());
create policy "admin permissions" on public.source_permissions for all using (public.is_admin()) with check (public.is_admin());
create policy "admin shops write" on public.record_shops for all using (public.is_admin()) with check (public.is_admin());
create policy "admin metadata evidence" on public.metadata_evidence for all using (public.is_admin()) with check (public.is_admin());
create policy "admin classifications" on public.release_classifications for all using (public.is_admin()) with check (public.is_admin());
create policy "admin matches" on public.provider_matches for all using (public.is_admin()) with check (public.is_admin());
create policy "admin match reviews" on public.match_reviews for all using (public.is_admin()) with check (public.is_admin());
create policy "admin jobs" on public.jobs for select using (public.is_admin());
create policy "admin runs" on public.ingestion_runs for select using (public.is_admin());
create policy "admin review" on public.review_queue for all using (public.is_admin()) with check (public.is_admin());
create policy "admin audit" on public.audit_events for select using (public.is_admin());
create policy "flags readable" on public.feature_flags for select using (true);
create policy "admin flags" on public.feature_flags for update using (public.is_admin()) with check (public.is_admin());
-- provider_cache: no client policies at all (service role only).

-- ---------------------------------------------------------------------
-- Per-user data: strict account isolation
-- ---------------------------------------------------------------------
create policy "own user row" on public.users for select using (authentication_reference = auth.uid() or public.is_admin());
create policy "own user update" on public.users for update using (authentication_reference = auth.uid()) with check (authentication_reference = auth.uid());
create policy "own preferences" on public.user_preferences for all using (user_id = public.current_app_user_id()) with check (user_id = public.current_app_user_id());
-- provider_connections: never readable by clients (tokens). Status is exposed via a view below.
create policy "own collections" on public.collections for all using (user_id = public.current_app_user_id()) with check (user_id = public.current_app_user_id());
create policy "own collection releases" on public.collection_releases for all
  using (exists (select 1 from public.collections c where c.id = collection_id and c.user_id = public.current_app_user_id()))
  with check (exists (select 1 from public.collections c where c.id = collection_id and c.user_id = public.current_app_user_id()));
create policy "own collection tracks" on public.collection_tracks for all
  using (exists (select 1 from public.collections c where c.id = collection_id and c.user_id = public.current_app_user_id()))
  with check (exists (select 1 from public.collections c where c.id = collection_id and c.user_id = public.current_app_user_id()));
create policy "own weekly playlists" on public.user_weekly_playlists for select using (user_id = public.current_app_user_id());

-- Token-free connection status for the signed-in user.
create or replace view public.my_provider_connections with (security_invoker = false) as
  select provider, connection_status, granted_scopes, token_expiry, updated_at
  from public.provider_connections
  where user_id = public.current_app_user_id();
grant select on public.my_provider_connections to authenticated;

-- Collection track saves must reference a track that belongs to the release.
create or replace function public.check_collection_track() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from public.release_tracks t where t.id = new.release_track_id and t.release_id = new.release_id and t.recording_id = new.recording_id) then
    raise exception 'release_track does not belong to release/recording';
  end if;
  return new;
end $$;
create trigger collection_tracks_consistency before insert or update on public.collection_tracks
  for each row execute function public.check_collection_track();

-- Account deletion: removes app data (cascades) and the auth user.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  insert into public.audit_events (action, entity_type, details) values ('account_deleted', 'user', '{}'::jsonb);
  delete from auth.users where id = uid; -- cascades to public.users and dependants
end $$;
revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------
-- Job queue: atomic claiming with leases (spec §15)
-- ---------------------------------------------------------------------
create or replace function public.claim_jobs(p_owner text, p_limit int default 5, p_lease interval default interval '2 minutes', p_types text[] default null)
returns setof public.jobs
language plpgsql security definer set search_path = public as $$
begin
  -- Recover expired leases.
  update public.jobs
     set status = case when attempt_count >= max_attempts then 'failed'::job_status else 'retrying'::job_status end,
         lease_owner = null, lease_expires_at = null,
         error_summary = coalesce(error_summary, 'Lease expired')
   where status = 'running' and lease_expires_at < now();

  return query
  with due as (
    select id from public.jobs
     where status in ('pending', 'retrying') and scheduled_at <= now()
       and (p_types is null or job_type = any (p_types))
     order by priority desc, scheduled_at, created_at
     limit least(p_limit, 25)
     for update skip locked
  )
  update public.jobs j
     set status = 'running', attempt_count = j.attempt_count + 1, lease_owner = p_owner, lease_expires_at = now() + p_lease
    from due where j.id = due.id
  returning j.*;
end $$;

create or replace function public.complete_job(p_id uuid, p_owner text) returns boolean
language sql security definer set search_path = public as $$
  update public.jobs set status = 'succeeded', completed_at = now(), lease_owner = null, lease_expires_at = null
   where id = p_id and status = 'running' and lease_owner = p_owner
  returning true
$$;

create or replace function public.fail_job(p_id uuid, p_owner text, p_error text, p_retryable boolean) returns boolean
language sql security definer set search_path = public as $$
  update public.jobs
     set status = case when p_retryable and attempt_count < max_attempts then 'retrying'::job_status else 'failed'::job_status end,
         scheduled_at = case when p_retryable then now() + (interval '30 seconds' * power(2, greatest(attempt_count - 1, 0))) else scheduled_at end,
         completed_at = case when p_retryable and attempt_count < max_attempts then null else now() end,
         error_summary = left(p_error, 500), lease_owner = null, lease_expires_at = null
   where id = p_id and status = 'running' and lease_owner = p_owner
  returning true
$$;

revoke all on function public.claim_jobs(text, int, interval, text[]) from public, anon, authenticated;
revoke all on function public.complete_job(uuid, text) from public, anon, authenticated;
revoke all on function public.fail_job(uuid, text, text, boolean) from public, anon, authenticated;

-- Publishing a week is idempotent: one current crate version per week.
create or replace function public.publish_crate(p_week uuid, p_title text, p_items jsonb, p_stats jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid; next_version int;
begin
  perform 1 from public.discovery_weeks where id = p_week for update;
  select coalesce(max(version), 0) + 1 into next_version from public.weekly_crates where discovery_week_id = p_week;
  update public.weekly_crates set is_current_version = false where discovery_week_id = p_week and is_current_version;
  insert into public.weekly_crates (discovery_week_id, title, version, stats) values (p_week, p_title, next_version, p_stats) returning id into new_id;
  insert into public.crate_items (crate_id, release_id, score, display_rank)
    select new_id, (i ->> 'release_id')::uuid, (i ->> 'score')::numeric, (i ->> 'display_rank')::int from jsonb_array_elements(p_items) i;
  update public.discovery_weeks set publication_status = 'published' where id = p_week;
  return new_id;
end $$;
revoke all on function public.publish_crate(uuid, text, jsonb, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Retention housekeeping
-- ---------------------------------------------------------------------
create or replace function public.apply_retention() returns void
language sql security definer set search_path = public as $$
  delete from public.provider_cache where expiry_timestamp < now();
  delete from public.provider_matches where retention_expiry < now();
  delete from public.audit_events where created_at < now() - interval '90 days';
  delete from public.ingestion_runs where started_at < now() - interval '90 days';
  update public.source_posts set permitted_content = jsonb_build_object('title', permitted_content ->> 'title') where retain_until is not null and retain_until < now();
$$;
revoke all on function public.apply_retention() from public, anon, authenticated;

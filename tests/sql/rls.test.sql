-- Row-level-security and integrity tests (COL-06 isolation, COL-09 account deletion, security). Run with tests/sql/run.sh.
-- Each block raises an exception on failure; ON_ERROR_STOP aborts the run.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

-- Fixture (as superuser, bypassing RLS)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.record_labels (id, name, normalised_name) values ('10000000-0000-0000-0000-000000000001', 'Demo Label', 'demo label');
insert into public.releases (id, title, label_id, origin) values ('20000000-0000-0000-0000-000000000001', 'Demo EP', '10000000-0000-0000-0000-000000000001', 'demo');
insert into public.recordings (id, title, normalised_title) values
  ('30000000-0000-0000-0000-000000000001', 'A1', 'a1'), ('30000000-0000-0000-0000-000000000002', 'B1', 'b1');
insert into public.release_tracks (id, release_id, recording_id, position) values
  ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'A1'),
  ('40000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'B1');
insert into public.discovery_weeks (id, week_key, start_timestamp, end_timestamp, publication_status) values
  ('50000000-0000-0000-0000-000000000001', '2026-W48', '2026-11-23T00:00:00Z', '2026-11-30T00:00:00Z', 'published'),
  ('50000000-0000-0000-0000-000000000002', '2026-W49', '2026-11-30T00:00:00Z', '2026-12-07T00:00:00Z', 'open');
insert into public.weekly_crates (discovery_week_id, title) values
  ('50000000-0000-0000-0000-000000000001', 'W48'), ('50000000-0000-0000-0000-000000000002', 'W49 draft');
insert into public.provider_connections (user_id, provider, encrypted_credentials, connection_status)
  select id, 'spotify', 'v1.ciphertext', 'connected' from public.users;

do $$ begin
  -- sign-up trigger provisioned users, preferences and a default collection
  if (select count(*) from public.collections) <> 2 then raise exception 'FAIL signup provisioning'; end if;
  raise notice 'PASS signup trigger provisions user, preferences and collection';
end $$;

-- ---------- User A ----------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);

do $$ declare cid uuid; begin
  select id into cid from public.collections;           -- RLS: only own collection visible
  if (select count(*) from public.collections) <> 1 then raise exception 'FAIL COL-06 user sees other collections'; end if;
  insert into public.collection_tracks (collection_id, release_id, recording_id, release_track_id)
    values (cid, '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001');
  insert into public.collection_releases (collection_id, release_id) values (cid, '20000000-0000-0000-0000-000000000001');
  raise notice 'PASS own track + release saves persist under RLS';
end $$;

do $$ begin
  begin
    insert into public.collection_tracks (collection_id, release_id, recording_id, release_track_id)
      select id, '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002' from public.collections;
    raise exception 'FAIL integrity: mismatched release_track accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'PASS track save must reference a track of that release/recording';
end $$;

do $$ begin
  begin
    update public.users set role = 'admin';
    raise exception 'FAIL SEC role escalation allowed';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'PASS user cannot self-promote to admin';
end $$;

do $$ begin
  begin
    perform encrypted_credentials from public.provider_connections;
    raise exception 'FAIL SEC token table queryable by client';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.provider_cache;
    raise exception 'FAIL SEC provider cache queryable by client';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.my_provider_connections) <> 1 then raise exception 'FAIL status view should show own connection only'; end if;
  raise notice 'PASS encrypted tokens unreadable; token-free status view scoped to self';
end $$;

do $$ begin
  if (select count(*) from public.weekly_crates) <> 1 then raise exception 'FAIL unpublished crate visible to member'; end if;
  if (select count(*) from public.jobs) <> 0 then raise exception 'FAIL jobs visible to member'; end if;
  raise notice 'PASS members see only published crates; no operational data';
end $$;

do $$ begin
  begin
    perform public.claim_jobs('x');
    raise exception 'FAIL job claiming callable by client';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS privileged job procedures not executable by clients';
end $$;

-- ---------- User B: strict isolation ----------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ declare n int; begin
  select count(*) into n from public.collection_tracks;
  if n <> 0 then raise exception 'FAIL COL-06 B can read A track saves'; end if;
  select count(*) into n from public.collection_releases;
  if n <> 0 then raise exception 'FAIL COL-06 B can read A release saves'; end if;
  delete from public.collection_tracks; -- must affect nothing of A's
  delete from public.collection_releases;
  raise notice 'PASS COL-06 user B cannot read or delete user A saves';
end $$;

reset role;
do $$ begin
  if (select count(*) from public.collection_tracks) <> 1 or (select count(*) from public.collection_releases) <> 1 then
    raise exception 'FAIL COL-06 B deleted A saves';
  end if;
end $$;
set role authenticated;
do $$ declare a_coll uuid; begin
  reset role;
  select c.id into a_coll from public.collections c join public.users u on u.id = c.user_id
    where u.authentication_reference = '00000000-0000-0000-0000-00000000000a';
  set role authenticated;
  begin
    execute format('insert into public.collection_releases (collection_id, release_id) values (%L, %L)', a_coll, '20000000-0000-0000-0000-000000000001');
    raise exception 'FAIL COL-06 B wrote into A collection';
  exception when insufficient_privilege then null; -- RLS WITH CHECK violation (42501)
  end;
  raise notice 'PASS COL-06 user B cannot write into user A collection';
end $$;

-- ---------- Anonymous ----------
select set_config('request.jwt.claim.sub', '', false);
set role anon;
do $$ begin
  if (select count(*) from public.collections) <> 0 then raise exception 'FAIL anon sees collections'; end if;
  if (select count(*) from public.releases) <> 1 then raise exception 'FAIL catalogue should be public'; end if;
  raise notice 'PASS anon: public catalogue only, no personal data';
end $$;

-- ---------- Account deletion (A) ----------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select public.delete_my_account();
reset role;
do $$ begin
  if exists (select 1 from public.users where authentication_reference = '00000000-0000-0000-0000-00000000000a') then raise exception 'FAIL COL-09 account deletion'; end if;
  if (select count(*) from public.collection_tracks) <> 0 then raise exception 'FAIL deletion did not cascade saves'; end if;
  if (select count(*) from public.collections) <> 1 then raise exception 'FAIL deletion removed other users data'; end if;
  raise notice 'PASS COL-09 account deletion cascades own data only';
end $$;

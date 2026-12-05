-- Defence in depth: tables holding provider credentials or provider responses
-- are service-role only. RLS already exposes no rows (no client policies);
-- revoking privileges makes any client query fail outright instead.
revoke all on table public.provider_connections from anon, authenticated;
revoke all on table public.provider_cache from anon, authenticated;

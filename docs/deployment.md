# Deployment

CR4TES has **not** been deployed anywhere. These are the steps for an operator who has the required accounts and authorisation.

## Demo deployment (no external services)

Any Node 22 host that runs `next start` works, as does Vercel.

1. Build with `npm ci && npm run build`. Start with `npm start`, or `next start -p $PORT`.
2. Set `NEXT_PUBLIC_APP_URL` to the public origin. Leave everything else empty.
3. Serve over HTTPS: the service worker and secure cookies need it. HSTS is sent in production.

`outputFileTracingIncludes` makes sure the demo catalogue under `fixtures/` ships with serverless output.

## With Supabase (accounts, cloud collections, live catalogue)

1. Create a project. Apply the migrations with `supabase db push`, or run `supabase/migrations/*.sql` in order. Run `npm run test:sql` against a scratch database first.
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and, on the server only, `SUPABASE_SERVICE_ROLE_KEY`.
3. Create the first admin with the service role: `update public.users set role = 'admin' where …`. Users can't promote themselves.
4. Set `CR4TES_MODE=live` only once real, permitted sources and data are in place. Live mode never shows demo data, so an empty database means an empty crate.

## Scheduled ingestion

1. Set `CRON_INTERNAL_SECRET` (`openssl rand -hex 24`).
2. Schedule `POST https://<app>/api/cron/ingest` with `Authorization: Bearer <secret>`, from Supabase Cron (`pg_net`) or Vercel Cron.
3. Without the live worker, this endpoint only dry-runs in demo mode and reports `awaiting_configuration` in live mode. See [discovery-operations.md](discovery-operations.md).

## Spotify and Meta

See [spotify.md](spotify.md). Turn on `ENABLE_SPOTIFY_*` only after the Spotify app is registered with the production redirect URI and its quota/review status allows your users.

Instagram needs:
- a Meta app with approved permissions;
- professional accounts that have granted access;
- `ENABLE_META_INGESTION=true`.

Without all three, the adapter reports `blocked`.

## Checklist before going public

- [ ] All secrets set in the host's secret store, none in `NEXT_PUBLIC_*`
- [ ] `TOKEN_ENCRYPTION_KEY` backed up. Losing it invalidates stored Spotify connections; users simply reconnect.
- [ ] Migrations applied and RLS tests run
- [ ] `ENABLE_SPOTIFY_TURNTABLE_SYNC=false`
- [ ] Source permissions recorded for every live source
- [ ] Privacy notice covers collections, the Spotify connection and account deletion (`delete_my_account()`)

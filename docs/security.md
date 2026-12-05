# Security

## Secrets

- Server secrets live in server-only env vars: `SUPABASE_SERVICE_ROLE_KEY`, `SPOTIFY_CLIENT_SECRET`, `META_*`, `TOKEN_ENCRYPTION_KEY`, `CRON_INTERNAL_SECRET`. Only `NEXT_PUBLIC_SUPABASE_URL` / `_PUBLISHABLE_KEY` and `NEXT_PUBLIC_APP_URL` are exposed to browsers.
- Server modules import `server-only`, so importing them into a client component fails the build.
- The e2e security test downloads the client JS chunks loaded by the home page and fails if any contains a server secret's env name. It also checks that cron, export and a forged OAuth callback are refused.
- `redactSecrets()` strips bearer tokens, keys and JWT-like strings from logged error output. User-facing errors are generic.
- No credentials are committed. `.env*` is git-ignored, and `.env.example` holds empty values only.

## Tokens

- Spotify tokens are AES-256-GCM encrypted with a random 96-bit IV and context-bound AAD (`cr4tes:spotify:v1`). The format is `v1.iv.tag.ciphertext`, and tampering or a wrong key fails closed.
- They are stored in an `HttpOnly`, `SameSite=Lax` cookie, which is `Secure` in production.
- The PKCE verifier and `state` are encrypted the same way, scoped to `/api/spotify`, and expire after 10 minutes. They are single-use: the cookie is deleted on read, with its matching path.

## Database (Supabase / Postgres)

RLS is enabled on **every** table. These boundaries are verified by `npm run test:sql` against the real migrations:

- Catalogue tables are publicly readable. Unpublished crates are visible only to admins.
- Per-user tables (collections, saves, preferences, weekly playlists) are visible only to their owner via `current_app_user_id()`. Writes into another user's collection are rejected by `WITH CHECK`.
- `provider_connections` (encrypted credentials) and `provider_cache` have no client policies **and** no client privileges. Users read connection status through the token-free `my_provider_connections` view.
- Users cannot change their own `role`; a trigger requires the service role.
- Job, publishing and retention procedures (`claim_jobs`, `complete_job`, `fail_job`, `publish_crate`, `apply_retention`) are revoked from `anon` and `authenticated`.
- `delete_my_account()` removes the auth user, and cascades delete only that user's data.
- An integrity trigger rejects a track save whose release track doesn't belong to the given release and recording.

## HTTP

- **CSP:** `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`. `form-action` allows only self and `accounts.spotify.com`. `connect-src` is self plus the configured Supabase origin.
- **Known gap:** `script-src` keeps `'unsafe-inline'` because Next's inline bootstrap needs it. A nonce-based CSP via middleware is the next step.
- **Other headers:** HSTS (production), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy`, and no `X-Powered-By`.
- **Cron:** `/api/cron/*` requires a bearer secret of at least 16 characters, compared in constant time. Without a configured secret, every request gets 401.
- **Disconnect:** the POST rejects cross-origin `Origin` headers.
- **Admin:** in demo mode, `/admin` actions are simulated and stored only in the browser. In live mode it requires the `admin` role (`getAdminAccess`).
- **Demo simulation:** `POST /api/demo/ingest` returns 404 in live mode. In demo mode it accepts only a validated `{"enabledOverrides": {…}}` body, runs the fixture pipeline with no network access and persists nothing. Simulated account, music-service and admin state lives in `localStorage` and never leaves the browser ([demo.md](demo.md)).

## Ingestion

- **`DATABASE_URL` is a privileged, server-only connection** that bypasses RLS. Only the worker uses it (`lib/database/ingestion-store.ts`, via `lib/ingestion/live-run.ts`, which imports `server-only`). It never handles user input: the cron route accepts only a validated `{"force": boolean}` body behind the bearer secret.
- Meta access tokens are sent as an `Authorization` header and never stored in source URLs. Run errors are passed through `redactSecrets` before they are stored or returned.

- Every live request goes through `safeFetch` (via `createLiveFetcher`), which enforces:
  - HTTP(S) only, with a host allowlist per source;
  - rejection of private, loopback and link-local addresses after DNS resolution;
  - manual redirect handling with re-validation, at most 3 hops;
  - a 10 s timeout and a 2 MB cap.
- Fetched HTML is converted to text (`htmlToText`) before extraction. Nothing from a source is rendered as HTML.
- CSV export prefixes cells that begin with `= + - @` or a tab/CR, to prevent formula injection.

## Out of scope by policy

No unauthorised social-media scraping, no bypassing authentication or anti-bot measures, no Spotify audio download, caching or redistribution, and no DRM circumvention. Instagram is accessed only via the official Graph API with the account owner's permission.

# Spotify integration

**Status: implemented, not verified live.** No Spotify app credentials were available while this was built. Every Spotify path is tested against a simulated port and recorded response shapes, and the UI reports Spotify as `awaiting_configuration`. Nothing in CR4TES claims a working live Spotify connection.

## What it is used for

1. **Matching:** finding the Spotify track for a CR4TES recording.
2. **Playlist export:** creating "CR4TES — Weekly Digs — [week range]" in the user's own account.

What it is **not** used for:
- Spotify audio never plays through the CR4TES turntable.
- Spotify audio is never downloaded, cached or redistributed.
- Spotify never drives the platter. `ENABLE_SPOTIFY_TURNTABLE_SYNC` must stay `false` unless Spotify's terms are confirmed in writing to allow the specific use. The deck animates only from the HTML media element playing CR4TES demo or permitted preview audio.

## Setup

1. Create an app at developer.spotify.com and add the redirect URI `${NEXT_PUBLIC_APP_URL}/api/spotify/callback`. Spotify requires a loopback IP (`127.0.0.1`), not `localhost`, for local development.
2. Set `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REDIRECT_URI` and `TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`). Then turn on `ENABLE_SPOTIFY_MATCHING` and/or `ENABLE_SPOTIFY_EXPORT`.
3. Apps in Development Mode work only for users added to the app's allowlist. CR4TES recognises the 403 Spotify returns for other users and explains it (SP-10), rather than showing a generic error.

## OAuth (Authorization Code + PKCE)

- `/api/spotify/login` creates a 96-character verifier (from 64 random bytes) and an S256 challenge, plus a `state`. Both are stored for 10 minutes in an encrypted HttpOnly cookie scoped to `/api/spotify`.
- `/api/spotify/callback` checks `state`, exchanges the code on the server, and stores the tokens AES-256-GCM-encrypted (AAD-bound) in an HttpOnly cookie. Client JavaScript never sees a token.
- Scopes are the minimum: `playlist-modify-private`, `playlist-modify-public`, `user-read-private`. Playback scopes are requested only if `ENABLE_SPOTIFY_PLAYBACK` is on.
- The client refreshes the token before expiry and once more on a 401. It honours `Retry-After` on 429 and backs off on 5xx (SP-08).
- `/api/spotify/disconnect` (POST, same-origin only) deletes both cookies (SP-03).
- *Limitation:* tokens live in the cookie in every mode. The `provider_connections` table, which stores encrypted credentials and is service-role only, is not written to yet.

## Matching model (`cr4tes-match-1.0.0`)

Each candidate is scored on title (Dice bigrams after normalisation), version agreement, artists, duration, ISRC and album.
- **Auto ≥ 0.90**, review 0.70–0.90, none < 0.70.
- Hard caps stop a confident wrong version: a remix, dub, live or instrumental version disagreement can never auto-match, and neither can large title or duration mismatches.
- ISRC agreement is strong evidence, but it is still checked against title and duration.
- If the top two candidates are within 0.03 of each other, the match is sent to review.
- Benchmark: `fixtures/matching/cases.json` holds 32 simulated cases covering versions, featured artists, remasters, near-duplicates and decoys. All 32 meet their expected decision, auto-accept precision is 100% (requirement ≥ 95%, SP-04), and every conflicting version is rejected (SP-05). The cases are simulated, so this is not a live Spotify benchmark.

## Playlist export (`features/playlists/export.ts`)

- The export takes the week's ranked **playlist candidates**: 30–60 tracks, at most 2 per release and 3 per artist.
- Only auto-matched tracks are included, plus review-level tracks if `includeReview` is set. If fewer than `minTracks` match (default 1), no playlist is created (`not_created`).
- The playlist is private, created via `POST /me/playlists`, and items are added in batches of 100.
- **Idempotent (SP-07):** passing the prior export record returns `already_exported` instead of creating a duplicate.
- **Manual edits are kept (SP-09):** if the playlist's snapshot ID has changed since CR4TES wrote it, the export reports `manually_modified` and doesn't overwrite.
- *Limitation:* without a database, prior export records aren't persisted between requests, so idempotency across sessions needs Supabase (`user_weekly_playlists`).

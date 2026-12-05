/**
 * Server-side configuration and feature flags. Flags are evaluated on the
 * server; the client only receives the derived, non-secret availability
 * summary (see getIntegrationStatus). Changing client state cannot enable
 * a restricted backend capability.
 */
import "server-only";

export type AppMode = "demo" | "live";

function flag(name: string): boolean {
  return process.env[name] === "true";
}

export function getMode(): AppMode {
  return process.env.CR4TES_MODE === "live" ? "live" : "demo";
}

export const serverConfig = {
  get supabaseUrl() {
    return process.env.NEXT_PUBLIC_SUPABASE_URL || null;
  },
  get supabaseKey() {
    return process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || null;
  },
  /** Direct Postgres connection for the ingestion worker (bypasses RLS; server-only). */
  get databaseUrl() {
    return process.env.DATABASE_URL || null;
  },
  get serviceRoleKey() {
    return process.env.SUPABASE_SERVICE_ROLE_KEY || null;
  },
  get spotify() {
    return {
      clientId: process.env.SPOTIFY_CLIENT_ID || null,
      clientSecret: process.env.SPOTIFY_CLIENT_SECRET || null,
      redirectUri: process.env.SPOTIFY_REDIRECT_URI || "http://127.0.0.1:3000/api/spotify/callback",
    };
  },
  get meta() {
    return { appId: process.env.META_APP_ID || null, appSecret: process.env.META_APP_SECRET || null, accessToken: process.env.META_ACCESS_TOKEN || null };
  },
  get tokenEncryptionKey() {
    return process.env.TOKEN_ENCRYPTION_KEY || null;
  },
  get cronSecret() {
    return process.env.CRON_INTERNAL_SECRET || null;
  },
};

export const flags = {
  get liveIngestion() {
    return flag("ENABLE_LIVE_INGESTION");
  },
  get spotifyMatching() {
    return flag("ENABLE_SPOTIFY_MATCHING");
  },
  get spotifyExport() {
    return flag("ENABLE_SPOTIFY_EXPORT");
  },
  get spotifyPlayback() {
    return flag("ENABLE_SPOTIFY_PLAYBACK");
  },
  /** Disabled unless compliance is confirmed — see docs/spotify.md. */
  get spotifyTurntableSync() {
    return flag("ENABLE_SPOTIFY_TURNTABLE_SYNC");
  },
  get metaIngestion() {
    return flag("ENABLE_META_INGESTION");
  },
};

export type IntegrationState =
  | "verified_live"
  | "awaiting_configuration"
  | "awaiting_approval"
  | "fixture_only"
  | "disabled_policy"
  | "disabled_flag"
  | "unavailable"
  | "active_demo";

export interface IntegrationStatus {
  key: string;
  name: string;
  state: IntegrationState;
  detail: string;
}

export function getIntegrationStatus(): { mode: AppMode; integrations: IntegrationStatus[] } {
  const mode = getMode();
  const supa = !!(serverConfig.supabaseUrl && serverConfig.supabaseKey);
  const sp = serverConfig.spotify;
  const spConfigured = !!(sp.clientId && sp.clientSecret && serverConfig.tokenEncryptionKey);
  const meta = serverConfig.meta;
  const list: IntegrationStatus[] = [
    {
      key: "demo",
      name: "Demonstration data & audio",
      state: mode === "demo" ? "active_demo" : "disabled_flag",
      detail: mode === "demo" ? "Fictional shops, releases and original audio processed through the real pipeline." : "Demo data is kept separate from live data and is not shown in live mode.",
    },
    {
      key: "supabase",
      name: "CR4TES accounts & cloud collections (Supabase)",
      state: supa ? "awaiting_approval" : "awaiting_configuration",
      detail: supa ? "Configured — connection verified at sign-in." : "Not configured. Collections are stored on this device (IndexedDB).",
    },
    {
      key: "ingestion",
      name: "Live record shop ingestion",
      state: !flags.liveIngestion ? "disabled_flag" : serverConfig.databaseUrl ? "awaiting_approval" : "awaiting_configuration",
      detail: !flags.liveIngestion
        ? "ENABLE_LIVE_INGESTION=false. The worker is tested against Postgres with fixture sources."
        : serverConfig.databaseUrl
          ? "Worker configured; retrieves only enabled sources with recorded permission. Not yet verified against real shop sources."
          : "DATABASE_URL is not set.",
    },
    {
      key: "instagram",
      name: "Instagram (official Meta Graph API)",
      state: !flags.metaIngestion ? "disabled_flag" : meta.appId && meta.accessToken ? "awaiting_approval" : "awaiting_configuration",
      detail: "No scraping. Requires a Meta app, eligible professional accounts and granted permissions.",
    },
    {
      key: "musicbrainz",
      name: "MusicBrainz enrichment",
      state: flags.liveIngestion ? "awaiting_approval" : "fixture_only",
      detail: "Rate-limited (1 req/s) with identifying User-Agent; used only in live ingestion.",
    },
    {
      key: "spotify",
      name: "Spotify account, matching & playlist export",
      state: !spConfigured ? "awaiting_configuration" : !(flags.spotifyMatching || flags.spotifyExport) ? "disabled_flag" : "awaiting_approval",
      detail: spConfigured ? "Configured. Development Mode limits apply (allowlisted users only)." : "SPOTIFY_CLIENT_ID / SECRET / TOKEN_ENCRYPTION_KEY not set.",
    },
    {
      key: "spotify-playback",
      name: "In-app Spotify playback (Web Playback SDK)",
      state: flags.spotifyPlayback && spConfigured ? "awaiting_approval" : "disabled_flag",
      detail: "Off by default. Requires Premium and policy review.",
    },
    {
      key: "spotify-turntable",
      name: "Spotify-synchronised turntable animation",
      state: "disabled_policy",
      detail: "Disabled: compliance of animating vinyl/tonearm with Spotify audio is unconfirmed. Turntable runs only with demonstration audio.",
    },
  ];
  return { mode, integrations: list };
}

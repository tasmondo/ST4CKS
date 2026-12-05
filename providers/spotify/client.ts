/**
 * Minimal Spotify Web API client (server-side). Handles token refresh,
 * 429 Retry-After back-off, 5xx retries and maps errors to safe messages.
 * Never logs tokens. Only endpoints the MVP needs: current user, search,
 * create playlist, add items. No audio is fetched, cached or redistributed.
 */
import { redactSecrets } from "@/lib/security/sanitize";
import type { ProviderCandidate } from "@/features/matching/confidence";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class SpotifyError extends Error {
  constructor(
    public readonly code: "unauthorised" | "forbidden" | "rate_limited" | "not_found" | "bad_request" | "server" | "network" | "development_mode",
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "SpotifyError";
  }
}

export interface SpotifyTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number; // epoch ms
  scope: string;
}

export interface SpotifyClientOptions {
  clientId: string;
  clientSecret?: string | null;
  tokens: SpotifyTokens;
  onTokens?: (t: SpotifyTokens) => Promise<void> | void;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
  now?: () => number;
}

const API = "https://api.spotify.com/v1";

export async function exchangeCode(p: { code: string; verifier: string; clientId: string; clientSecret?: string | null; redirectUri: string; fetch?: FetchLike; now?: () => number }): Promise<SpotifyTokens> {
  const f = p.fetch ?? fetch;
  const body = new URLSearchParams({ grant_type: "authorization_code", code: p.code, redirect_uri: p.redirectUri, client_id: p.clientId, code_verifier: p.verifier });
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
  if (p.clientSecret) headers.Authorization = `Basic ${Buffer.from(`${p.clientId}:${p.clientSecret}`).toString("base64")}`;
  const res = await f("https://accounts.spotify.com/api/token", { method: "POST", headers, body });
  if (!res.ok) throw new SpotifyError(res.status === 400 ? "bad_request" : "server", "Spotify sign-in could not be completed. Please try again.", res.status);
  const j = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
  return { accessToken: j.access_token, refreshToken: j.refresh_token ?? null, expiresAt: (p.now ?? Date.now)() + j.expires_in * 1000, scope: j.scope ?? "" };
}

export class SpotifyClient {
  private tokens: SpotifyTokens;
  private f: FetchLike;
  private sleep: (ms: number) => Promise<void>;
  private now: () => number;
  constructor(private o: SpotifyClientOptions) {
    this.tokens = o.tokens;
    this.f = o.fetch ?? fetch;
    this.sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = o.now ?? Date.now;
  }

  private async refresh(): Promise<void> {
    if (!this.tokens.refreshToken) throw new SpotifyError("unauthorised", "Your Spotify connection has expired. Please reconnect Spotify.");
    const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: this.tokens.refreshToken, client_id: this.o.clientId });
    const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
    if (this.o.clientSecret) headers.Authorization = `Basic ${Buffer.from(`${this.o.clientId}:${this.o.clientSecret}`).toString("base64")}`;
    const res = await this.f("https://accounts.spotify.com/api/token", { method: "POST", headers, body });
    if (!res.ok) throw new SpotifyError("unauthorised", "Your Spotify connection has expired or was revoked. Please reconnect Spotify.", res.status);
    const j = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
    this.tokens = { accessToken: j.access_token, refreshToken: j.refresh_token ?? this.tokens.refreshToken, expiresAt: this.now() + j.expires_in * 1000, scope: j.scope ?? this.tokens.scope };
    await this.o.onTokens?.(this.tokens);
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const max = this.o.maxRetries ?? 3;
    let refreshed = false;
    for (let attempt = 0; ; attempt++) {
      if (this.tokens.expiresAt - 60_000 < this.now()) {
        await this.refresh();
        refreshed = true;
      }
      let res: Response;
      try {
        res = await this.f(`${API}${path}`, {
          method,
          headers: { Authorization: `Bearer ${this.tokens.accessToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (e) {
        if (attempt < max) {
          await this.sleep(500 * 2 ** attempt);
          continue;
        }
        throw new SpotifyError("network", `Spotify could not be reached. ${redactSecrets(e instanceof Error ? e.message : "")}`.trim());
      }
      if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
      if (res.status === 401 && !refreshed) {
        await this.refresh();
        refreshed = true;
        continue;
      }
      if (res.status === 429 && attempt < max) {
        const ra = Number(res.headers.get("retry-after") ?? "1");
        await this.sleep(Math.min(30, Number.isFinite(ra) ? ra : 1) * 1000);
        continue;
      }
      if (res.status >= 500 && attempt < max) {
        await this.sleep(500 * 2 ** attempt);
        continue;
      }
      const text = await res.text().catch(() => "");
      if (res.status === 403)
        throw new SpotifyError(/developer|user not registered|not.*allowlist/i.test(text) ? "development_mode" : "forbidden", /developer|user not registered/i.test(text) ? "This Spotify app is in Development Mode and your account is not on its allowlist." : "Spotify refused this action for your account.", 403);
      if (res.status === 401) throw new SpotifyError("unauthorised", "Your Spotify connection has expired. Please reconnect Spotify.", 401);
      if (res.status === 429) throw new SpotifyError("rate_limited", "Spotify is rate limiting requests. Please try again shortly.", 429);
      if (res.status === 404) throw new SpotifyError("not_found", "Spotify could not find that item.", 404);
      if (res.status >= 500) throw new SpotifyError("server", "Spotify is having problems right now. Please try again later.", res.status);
      throw new SpotifyError("bad_request", "Spotify rejected the request.", res.status);
    }
  }

  me() {
    return this.request<{ id: string; display_name: string | null; product?: string; country?: string }>("GET", "/me");
  }

  async searchTracks(q: string, limit = 5, market?: string): Promise<ProviderCandidate[]> {
    const p = new URLSearchParams({ q, type: "track", limit: String(limit) });
    if (market) p.set("market", market);
    const j = await this.request<{ tracks: { items: Array<{ id: string; uri: string; name: string; duration_ms: number; is_playable?: boolean; external_ids?: { isrc?: string }; artists: Array<{ name: string }>; album?: { name: string } }> } }>("GET", `/search?${p}`);
    return j.tracks.items.map((t) => ({ id: t.id, uri: t.uri, name: t.name, artists: t.artists.map((a) => a.name), durationMs: t.duration_ms, isrc: t.external_ids?.isrc ?? null, albumName: t.album?.name ?? null, isPlayable: t.is_playable ?? null }));
  }

  createPlaylist(name: string, description: string, isPublic: boolean) {
    // Current endpoint: POST /me/playlists (user-id variant deprecated).
    return this.request<{ id: string; external_urls: { spotify: string }; snapshot_id: string }>("POST", `/me/playlists`, { name, description, public: isPublic });
  }

  /** Adds items in batches of 100, in order. Returns the final snapshot id. */
  async addItems(playlistId: string, uris: string[]): Promise<{ added: number; snapshotId?: string }> {
    let added = 0;
    let snapshotId: string | undefined;
    for (let i = 0; i < uris.length; i += 100) {
      const batch = uris.slice(i, i + 100);
      const r = await this.request<{ snapshot_id?: string }>("POST", `/playlists/${encodeURIComponent(playlistId)}/items`, { uris: batch });
      snapshotId = r?.snapshot_id ?? snapshotId;
      added += batch.length;
    }
    return { added, snapshotId };
  }

  async getSnapshot(playlistId: string): Promise<string | null> {
    const r = await this.request<{ snapshot_id?: string }>("GET", `/playlists/${encodeURIComponent(playlistId)}?fields=snapshot_id`);
    return r?.snapshot_id ?? null;
  }
}

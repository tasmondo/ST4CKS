/**
 * Spotify integration tests against a MOCKED Spotify API (no network).
 * These verify our client/export logic; they are not live-service tests.
 */
import data from "@/fixtures/matching/cases.json";
import { matchRecording, buildSearchQuery, AUTO_THRESHOLD } from "@/features/matching/confidence";
import { buildAuthorizeUrl, codeChallengeS256, createCodeVerifier, spotifyScopes } from "@/providers/spotify/pkce";
import { SpotifyClient, SpotifyError, exchangeCode, type SpotifyTokens } from "@/providers/spotify/client";
import { exportPlaylist } from "@/features/playlists/export";
import { playlistName } from "@/features/playlists/candidates";

type Case = (typeof data.cases)[number];
const withUri = (c: Case) => c.candidates.map((x) => ({ ...x, uri: `spotify:track:${x.id}` }));

describe("SP-04 / SP-05 matching benchmark", () => {
  it(`has ≥30 labelled cases and every case meets its expected decision`, () => {
    expect(data.cases.length).toBeGreaterThanOrEqual(30);
    const failures = data.cases.filter((c) => {
      const r = matchRecording(c.local, withUri(c));
      return r.decision !== c.expected.decision || r.candidateId !== c.expected.candidateId;
    });
    expect(failures.map((f) => f.id)).toEqual([]);
  });
  it("≥95% precision among automatically accepted matches", () => {
    let auto = 0;
    let correct = 0;
    for (const c of data.cases) {
      const r = matchRecording(c.local, withUri(c));
      if (r.decision !== "auto") continue;
      auto++;
      if (c.expected.decision === "auto" && r.candidateId === c.expected.candidateId) correct++;
    }
    expect(auto).toBeGreaterThanOrEqual(10);
    expect(correct / auto).toBeGreaterThanOrEqual(0.95);
  });
  it("known conflicting versions are never auto-accepted", () => {
    const conflicts = data.cases.filter((c) => /must not match|mismatch|impostor/i.test(c.description));
    expect(conflicts.length).toBeGreaterThanOrEqual(4);
    for (const c of conflicts) expect(matchRecording(c.local, withUri(c)).decision).not.toBe("auto");
  });
  it("search queries use ISRC when available and strip quotes otherwise", () => {
    expect(buildSearchQuery({ title: "X", artists: ["Y"], isrc: "XX-C4T-26-00001" })).toBe("isrc:XXC4T2600001");
    expect(buildSearchQuery({ title: 'Say "Hi" (Dub)', artists: ["O'Neil"] })).toBe("track:Say Hi artist:ONeil");
    expect(AUTO_THRESHOLD).toBe(0.9);
  });
});

describe("SP-01 / SP-02 OAuth (PKCE) and token refresh", () => {
  it("builds a PKCE S256 authorise URL with minimal scopes", async () => {
    const v = createCodeVerifier();
    expect(v.length).toBeGreaterThanOrEqual(43);
    expect(v.length).toBeLessThanOrEqual(128);
    expect(v).toMatch(/^[A-Za-z0-9\-_]+$/);
    // RFC 7636 Appendix B test vector
    expect(await codeChallengeS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    const u = new URL(buildAuthorizeUrl({ clientId: "cid", redirectUri: "http://127.0.0.1:3000/api/spotify/callback", state: "st", challenge: "ch", scopes: spotifyScopes({ playback: false }) }));
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("scope")).not.toMatch(/streaming/);
    expect(spotifyScopes({ playback: true })).toContain("streaming");
  });
  it("exchanges the code and refreshes expired tokens without leaking them in errors", async () => {
    const calls: string[] = [];
    const fetchMock = async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.includes("/api/token")) {
        const body = String(init?.body);
        if (body.includes("authorization_code")) return Response.json({ access_token: "AT1", refresh_token: "RT1", expires_in: 3600, scope: "playlist-modify-private" });
        return Response.json({ access_token: "AT2", expires_in: 3600 });
      }
      const auth = (init?.headers as Record<string, string>).Authorization;
      if (auth === "Bearer AT1") return new Response("expired", { status: 401 });
      return Response.json({ id: "user1", display_name: "U" });
    };
    const t = await exchangeCode({ code: "c", verifier: "v", clientId: "cid", redirectUri: "r", fetch: fetchMock, now: () => 0 });
    expect(t).toMatchObject({ accessToken: "AT1", refreshToken: "RT1", expiresAt: 3_600_000 });
    let saved: SpotifyTokens | null = null;
    const client = new SpotifyClient({ clientId: "cid", tokens: t, fetch: fetchMock, now: () => 0, onTokens: (x) => void (saved = x), sleep: async () => {} });
    expect((await client.me()).id).toBe("user1");
    expect(saved).toMatchObject({ accessToken: "AT2", refreshToken: "RT1" });
    expect(calls.filter((c) => c.includes("/api/token"))).toHaveLength(2);
  });
  it("a revoked refresh token yields a reconnect message (no token contents)", async () => {
    const f = async (url: string) => (url.includes("/api/token") ? new Response("invalid_grant", { status: 400 }) : new Response("", { status: 401 }));
    const client = new SpotifyClient({ clientId: "cid", tokens: { accessToken: "SECRET_AT", refreshToken: "SECRET_RT", expiresAt: 0, scope: "" }, fetch: f, now: () => 10, sleep: async () => {} });
    const err = await client.me().catch((e) => e);
    expect(err).toBeInstanceOf(SpotifyError);
    expect(err.code).toBe("unauthorised");
    expect(String(err.message)).not.toMatch(/SECRET/);
  });
});

describe("SP-08 rate limits and errors", () => {
  it("honours Retry-After on 429 and then succeeds", async () => {
    const sleeps: number[] = [];
    let n = 0;
    const f = async () => (n++ < 2 ? new Response("", { status: 429, headers: { "Retry-After": "2" } }) : Response.json({ id: "u" }));
    const client = new SpotifyClient({ clientId: "c", tokens: { accessToken: "a", refreshToken: null, expiresAt: Infinity, scope: "" }, fetch: f, sleep: async (ms) => void sleeps.push(ms) });
    expect((await client.me()).id).toBe("u");
    expect(sleeps).toEqual([2000, 2000]);
  });
  it("gives up with a rate_limited error after max retries (quota exhaustion)", async () => {
    const f = async () => new Response("", { status: 429, headers: { "Retry-After": "1" } });
    const client = new SpotifyClient({ clientId: "c", tokens: { accessToken: "a", refreshToken: null, expiresAt: Infinity, scope: "" }, fetch: f, sleep: async () => {}, maxRetries: 2 });
    await expect(client.me()).rejects.toMatchObject({ code: "rate_limited" });
  });
  it("SP-10 Development Mode / missing permission produces an accurate message", async () => {
    const f = async () => new Response("User not registered in the Developer Dashboard", { status: 403 });
    const client = new SpotifyClient({ clientId: "c", tokens: { accessToken: "a", refreshToken: null, expiresAt: Infinity, scope: "" }, fetch: f, sleep: async () => {} });
    await expect(client.me()).rejects.toMatchObject({ code: "development_mode" });
  });
});

describe("SP-06 / SP-07 / SP-09 playlist export", () => {
  const cands = data.cases.map((c) => ({ recordingId: c.id, local: c.local }));
  function port() {
    // Several fixtures share a query (same title/artist, different scenario): serve them in order.
    const queue = new Map<string, ReturnType<typeof withUri>[]>();
    for (const c of data.cases) queue.set(buildSearchQuery(c.local), [...(queue.get(buildSearchQuery(c.local)) ?? []), withUri(c)]);
    const created: Array<{ name: string; uris: string[] }> = [];
    return {
      created,
      p: {
        search: async (q: string) => queue.get(q)?.shift() ?? [],
        createPlaylist: async (name: string) => (created.push({ name, uris: [] }), { id: `pl${created.length}`, url: `https://open.spotify.invalid/pl${created.length}` }),
        addItems: async (_id: string, uris: string[]) => (created[created.length - 1]!.uris.push(...uris), { added: uris.length, snapshotId: "snap1" }),
        getSnapshot: async () => "snap1",
      },
    };
  }
  it("creates a correctly named playlist containing only confident matches, in order, without duplicates", async () => {
    const { created, p } = port();
    const name = playlistName("30 Nov – 6 Dec 2026");
    expect(name).toBe("CR4TES — Weekly Digs — 30 Nov – 6 Dec 2026");
    const rep = await exportPlaylist({ name, description: "d", candidates: cands, port: p });
    expect(rep.status).toBe("created");
    expect(created).toHaveLength(1);
    const expectedAuto = data.cases.filter((c) => c.expected.decision === "auto").map((c) => `spotify:track:${c.expected.candidateId}`);
    expect(created[0]!.uris).toEqual([...new Set(expectedAuto)]);
    expect(rep.needsReview.length + rep.unmatched.length + rep.matched.length).toBe(cands.length);
    expect(rep.snapshotId).toBe("snap1");
  });
  it("a repeated job does not create a duplicate playlist", async () => {
    const { created, p } = port();
    const rep = await exportPlaylist({ name: "n", description: "d", candidates: cands, port: p, prior: { playlistId: "plX", playlistUrl: "u", snapshotId: "snap1" } });
    expect(rep.status).toBe("already_exported");
    expect(created).toHaveLength(0);
  });
  it("manual modifications in Spotify are detected and never overwritten", async () => {
    const { created, p } = port();
    p.getSnapshot = async () => "user-edited-snapshot";
    const rep = await exportPlaylist({ name: "n", description: "d", candidates: cands, port: p, prior: { playlistId: "plX", playlistUrl: "u", snapshotId: "snap1" } });
    expect(rep.status).toBe("manually_modified");
    expect(created).toHaveLength(0);
  });
  it("does not create a playlist when there are too few confident matches", async () => {
    const { created, p } = port();
    const rep = await exportPlaylist({ name: "n", description: "d", candidates: cands.slice(0, 2), port: p, minTracks: 5 });
    expect(rep.status).toBe("not_created");
    expect(created).toHaveLength(0);
  });
});

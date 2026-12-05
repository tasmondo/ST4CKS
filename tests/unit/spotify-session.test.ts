import { beforeEach, describe, expect, test, vi } from "vitest";

// In-memory stand-in for next/headers cookies(), recording the path of each cookie.
const jar = new Map<string, { value: string; path: string }>();
const key = (name: string, path: string) => `${path}|${name}`;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => [...jar.entries()].find(([k]) => k.endsWith(`|${name}`))?.[1],
    set: (name: string, value: string, o: { path?: string }) => void jar.set(key(name, o.path ?? "/"), { value, path: o.path ?? "/" }),
    delete: (o: string | { name: string; path?: string }) => {
      const { name, path } = typeof o === "string" ? { name: o, path: "/" } : { name: o.name, path: o.path ?? "/" };
      jar.delete(key(name, path)); // a browser only removes the cookie whose path matches
    },
  }),
}));

describe("SP-03 Spotify disconnection", () => {
  beforeEach(() => {
    jar.clear();
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  });

  test("clearSpotify removes the encrypted token cookie and the path-scoped PKCE cookie", async () => {
    const s = await import("@/lib/auth/spotify-session");
    await s.storeSpotifyTokens({ accessToken: "a", refreshToken: "r", expiresAt: Date.now() + 1000, scope: "" });
    await s.storePkce({ verifier: "v", state: "st" });
    expect(jar.size).toBe(2);
    expect([...jar.values()].every((c) => !c.value.includes("refresh"))).toBe(true); // encrypted at rest
    await s.clearSpotify();
    expect(jar.size).toBe(0);
    expect(await s.readSpotifyTokens()).toBeNull();
  });

  test("disconnect route rejects cross-origin posts", async () => {
    const { POST } = await import("@/app/api/spotify/disconnect/route");
    const res = await POST(new Request("http://127.0.0.1:3000/api/spotify/disconnect", { method: "POST", headers: { origin: "https://evil.example" } }));
    expect(res.status).toBe(403);
  });
});

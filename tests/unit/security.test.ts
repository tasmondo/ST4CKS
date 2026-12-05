import { assertAllowedUrl, isPrivateAddress, safeFetch, DisallowedDestinationError } from "@/lib/security/ssrf";
import { htmlToText, redactSecrets } from "@/lib/security/sanitize";
import { encryptToken, decryptToken, parseKey, TokenCryptoError } from "@/lib/security/token-crypto";
import { verifyCronSecret } from "@/lib/security/cron";
import { parseFeed, parseJsonLdPage, ADAPTERS } from "@/providers/sources/adapters";
import { randomBytes } from "node:crypto";
import type { DiscoverySource } from "@/types/domain";

const src = (over: Partial<DiscoverySource> = {}): DiscoverySource =>
  ({ id: "src_t", shopId: "shop_t", adapterType: "rss", endpoint: "https://shop.example/feed", configuration: {}, permissionStatus: "permitted", permissionBasis: "test", refreshIntervalMinutes: 60, enabled: true, operationalStatus: "healthy", lastSuccessfulIngestion: null, sourceQuality: 0.5, origin: "demo", ...over }) as DiscoverySource;

describe("SSRF guard (ingestion rejects disallowed destinations)", () => {
  const allow = ["shop.example", "feeds.example.org"];
  it.each([
    ["http://localhost/feed"],
    ["http://127.0.0.1/feed"],
    ["http://10.0.0.5/x"],
    ["http://169.254.169.254/latest/meta-data"],
    ["http://[::1]/"],
    ["http://[fd00::1]/"],
    ["file:///etc/passwd"],
    ["gopher://shop.example/"],
    ["https://user:pw@shop.example/"],
    ["https://evil.example/feed"],
    ["https://shop.example:8443/feed"],
    ["https://metadata.google.internal/"],
    ["https://shop.example.evil.com/feed"],
  ])("rejects %s", (u) => {
    expect(() => assertAllowedUrl(u, allow)).toThrow(DisallowedDestinationError);
  });
  it("allows approved hosts and their subdomains", () => {
    expect(assertAllowedUrl("https://shop.example/feed.xml", allow).hostname).toBe("shop.example");
    expect(assertAllowedUrl("https://www.shop.example/feed.xml", allow).hostname).toBe("www.shop.example");
  });
  it("classifies private address ranges", () => {
    for (const ip of ["10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "127.0.0.1", "0.0.0.0", "169.254.1.1", "100.64.0.1", "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "172.32.0.1", "1.1.1.1"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("blocks DNS rebinding (approved host resolving to a private IP) before any request", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    await expect(safeFetch("https://shop.example/feed", { allowlist: ["shop.example"], resolver: async () => ["10.0.0.7"] })).rejects.toThrow(/private/);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
  it("re-validates every redirect hop", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } }));
    await expect(safeFetch("https://shop.example/feed", { allowlist: ["shop.example"], resolver: async () => ["93.184.216.34"] })).rejects.toThrow(DisallowedDestinationError);
    spy.mockRestore();
  });
  it("enforces response size limits", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("x".repeat(5000), { status: 200, headers: { "content-type": "text/xml" } }));
    await expect(safeFetch("https://shop.example/feed", { allowlist: ["shop.example"], resolver: async () => ["93.184.216.34"], maxBytes: 1000 })).rejects.toThrow(/too large/);
    spy.mockRestore();
  });
});

describe("untrusted HTML / XML cannot execute", () => {
  it("strips scripts, handlers and iframes to plain text", () => {
    const t = htmlToText(`<p>New in <b>today</b></p><script>alert(1)</script><img src=x onerror=alert(2)><iframe src="javascript:alert(3)"></iframe>`);
    expect(t).toBe("New in today");
    expect(t).not.toMatch(/alert|script|onerror/);
  });
  it("rejects XML with DTD/entity declarations (XXE / billion laughs)", () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE r [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss><channel><item><title>&x;</title></item></channel></rss>`;
    expect(() => parseFeed(src(), xxe, new Date())).toThrow(/DTD|entity/i);
  });
  it("feed item HTML is reduced to text", () => {
    const rss = `<rss><channel><item><title>New in: A – B [LBL001]</title><link>https://shop.example/a</link><guid>g1</guid><pubDate>Mon, 30 Nov 2026 10:00:00 GMT</pubDate><description><![CDATA[<p>Great</p><script>steal()</script>]]></description></item></channel></rss>`;
    const items = parseFeed(src(), rss, new Date("2026-12-01T00:00:00Z"));
    expect(items[0]!.text).not.toMatch(/steal|<script/);
  });
  it("JSON-LD in pages is parsed as data, never evaluated", () => {
    const html = `<html><head><link rel="canonical" href="https://shop.example/p"><script type="application/ld+json">{"@type":"MusicAlbum","name":"X</script><script>alert(1)</script>"}</script></head><body></body></html>`;
    expect(() => parseJsonLdPage(src({ adapterType: "website_jsonld" }), html, new Date())).not.toThrow();
  });
});

describe("Instagram adapter (official Graph API only)", () => {
  it("is blocked in live mode unless ENABLE_META_INGESTION is set", async () => {
    const ig = ADAPTERS.instagram_graph;
    expect(ig).toBeDefined();
    const s = src({ adapterType: "instagram_graph", origin: "live", endpoint: "https://graph.facebook.com/v21.0/123/media" });
    const fetcher = vi.fn();
    const prev = process.env.ENABLE_META_INGESTION;
    delete process.env.ENABLE_META_INGESTION;
    const out = await ig!.retrieve(s, { fetcher, now: new Date(), endpoint: s.endpoint } as never);
    expect(out.status).toBe("blocked");
    expect(out.items).toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
    process.env.ENABLE_META_INGESTION = prev;
  });
});

describe("token encryption at rest", () => {
  const key = randomBytes(32);
  it("round-trips and binds ciphertext to its owner (AAD)", () => {
    const c = encryptToken("refresh-abc", key, "user1:spotify");
    expect(c.startsWith("v1.")).toBe(true);
    expect(c).not.toContain("refresh-abc");
    expect(decryptToken(c, key, "user1:spotify")).toBe("refresh-abc");
    expect(() => decryptToken(c, key, "user2:spotify")).toThrow(TokenCryptoError);
  });
  it("detects tampering and wrong keys; validates key length", () => {
    const c = encryptToken("x", key, "a");
    const parts = c.split(".");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decryptToken(parts.join("."), key, "a")).toThrow(TokenCryptoError);
    expect(() => decryptToken(c, randomBytes(32), "a")).toThrow(TokenCryptoError);
    expect(() => parseKey(Buffer.alloc(16).toString("base64"))).toThrow();
    expect(() => parseKey(null)).toThrow(/not configured/);
  });
});

describe("internal cron endpoint auth", () => {
  it("fails closed and compares in constant time", () => {
    const s = "a".repeat(32);
    expect(verifyCronSecret(`Bearer ${s}`, s)).toBe(true);
    expect(verifyCronSecret(`Bearer ${s}x`, s)).toBe(false);
    expect(verifyCronSecret(null, s)).toBe(false);
    expect(verifyCronSecret("Bearer short", "short")).toBe(false); // too-short secret never accepted
    expect(verifyCronSecret(`Bearer ${s}`, null)).toBe(false);
  });
});

describe("credentials are excluded from logs", () => {
  it("redacts bearer headers, query secrets, JSON tokens and JWTs", () => {
    const line = `Authorization: Bearer abc.def.ghi url=https://x/?access_token=SECRET123&client_secret=S2 body={"refresh_token":"RT"} jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N`;
    const r = redactSecrets(line);
    for (const s of ["abc.def.ghi", "SECRET123", "S2&", '"RT"', "eyJhbGci"]) expect(r).not.toContain(s);
  });
});

import { afterEach, describe, expect, test } from "vitest";
import { isSourceDue, MAX_CATCH_UP_WEEKS, planWeeks, sameCrate } from "@/features/ingestion/live-plan";
import { weekFromId } from "@/features/discovery/week";
import { toUuid } from "@/lib/database/ids";
import { createLiveFetcher } from "@/lib/ingestion/live-fetcher";

const at = (iso: string) => new Date(iso);
const ids = (ws: Array<{ id: string }>) => ws.map((w) => w.id);

describe("live week planning", () => {
  const firstRun = at("2026-11-01T12:00:00Z"); // Sunday of 2026-W44

  test("before the Monday 09:00 target the closed week is processed but not published", () => {
    // Monday 30 Nov 2026 08:00 London (GMT) — W48 closed at 00:00, target 09:00.
    const p = planWeeks(at("2026-11-30T08:00:00Z"), new Set(["2026-W47"]), firstRun);
    expect(ids(p.weeks)).toEqual(["2026-W48", "2026-W49"]);
    expect(ids(p.publish)).toEqual([]);
    const later = planWeeks(at("2026-11-30T09:00:00Z"), new Set(["2026-W47"]), firstRun);
    expect(ids(later.publish)).toEqual(["2026-W48"]);
  });

  test("publication target follows Europe/London time across the October clock change (DISC-09)", () => {
    // W43 2026 ends Sunday 25 Oct (clocks go back); target is Monday 26 Oct 09:00 GMT = 09:00Z.
    const pub = new Set(["2026-W42"]);
    expect(ids(planWeeks(at("2026-10-26T08:59:00Z"), pub, at("2026-10-01T00:00:00Z")).publish)).toEqual([]);
    expect(ids(planWeeks(at("2026-10-26T09:00:00Z"), pub, at("2026-10-01T00:00:00Z")).publish)).toEqual(["2026-W43"]);
    // In BST (summer) the same rule is 08:00Z.
    expect(ids(planWeeks(at("2026-06-22T08:00:00Z"), new Set(["2026-W24"]), at("2026-06-01T00:00:00Z")).publish)).toEqual(["2026-W25"]);
  });

  test("catches up missed weeks after the last published one, at most MAX_CATCH_UP_WEEKS", () => {
    const p = planWeeks(at("2026-12-01T12:00:00Z"), new Set(["2026-W45"]), firstRun);
    expect(ids(p.publish)).toEqual(["2026-W46", "2026-W47", "2026-W48"]);
    const capped = planWeeks(at("2026-12-01T12:00:00Z"), new Set(), at("2026-01-01T00:00:00Z"));
    expect(capped.publish).toHaveLength(MAX_CATCH_UP_WEEKS);
  });

  test("never publishes weeks that ended before live ingestion first ran", () => {
    expect(planWeeks(at("2026-12-01T12:00:00Z"), new Set(), null).publish).toEqual([]);
    const p = planWeeks(at("2026-12-01T12:00:00Z"), new Set(), at("2026-11-28T10:00:00Z")); // during W48
    expect(ids(p.publish)).toEqual(["2026-W48"]);
  });

  test("always ends with the open week, which is never published", () => {
    const p = planWeeks(at("2026-12-03T12:00:00Z"), new Set(["2026-W48"]), firstRun);
    expect(ids(p.weeks)).toEqual(["2026-W49"]);
    expect(p.current.id).toBe("2026-W49");
    expect(p.publish).toEqual([]);
  });
});

describe("source scheduling", () => {
  const now = at("2026-12-01T12:00:00Z");
  test("due when never retrieved or the refresh interval elapsed", () => {
    expect(isSourceDue({ refreshIntervalMinutes: 360, lastAttemptAt: null, retryAfter: null }, now).due).toBe(true);
    expect(isSourceDue({ refreshIntervalMinutes: 360, lastAttemptAt: "2026-12-01T06:00:00Z", retryAfter: null }, now).due).toBe(true);
    expect(isSourceDue({ refreshIntervalMinutes: 360, lastAttemptAt: "2026-12-01T06:00:01Z", retryAfter: null }, now).due).toBe(false);
  });
  test("Retry-After is honoured even when forced", () => {
    const s = { refreshIntervalMinutes: 60, lastAttemptAt: "2026-12-01T00:00:00Z", retryAfter: "2026-12-01T13:00:00Z" };
    expect(isSourceDue(s, now).due).toBe(false);
    expect(isSourceDue(s, now, true).due).toBe(false);
    expect(isSourceDue({ ...s, retryAfter: null }, now, true).due).toBe(true);
  });
});

test("sameCrate compares ordered release keys", () => {
  const a = [{ releaseKey: "r1", rank: 1 }, { releaseKey: "r2", rank: 2 }];
  expect(sameCrate(a, [...a].reverse())).toBe(true);
  expect(sameCrate(a, [{ releaseKey: "r2", rank: 1 }, { releaseKey: "r1", rank: 2 }])).toBe(false);
  expect(sameCrate(a, a.slice(0, 1))).toBe(false);
});

test("pipeline keys map to stable, valid, distinct UUIDs", () => {
  const u = toUuid("rel_abc");
  expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(toUuid("rel_abc")).toBe(u);
  expect(toUuid("rel_abd")).not.toBe(u);
});

describe("live fetcher (SSRF guard)", () => {
  test("refuses hosts outside the source's allowlist before any network access", async () => {
    let resolved = false;
    const f = createLiveFetcher({ allowlist: ["shop.example"], resolver: async () => ((resolved = true), ["93.184.216.34"]) });
    await expect(f("https://elsewhere.example/feed.xml", { headers: {} })).rejects.toThrow(/not an approved ingestion domain/);
    expect(resolved).toBe(false);
  });
  test("an empty allowlist refuses everything", async () => {
    const f = createLiveFetcher({ allowlist: [] });
    await expect(f("https://shop.example/feed.xml", { headers: {} })).rejects.toThrow(/not an approved/);
  });
  test("refuses allowlisted hosts that resolve to private addresses (DNS rebinding)", async () => {
    const f = createLiveFetcher({ allowlist: ["shop.example"], resolver: async () => ["10.0.0.5"] });
    await expect(f("https://shop.example/feed.xml", { headers: {} })).rejects.toThrow(/private/);
  });
});

describe("live run composition", () => {
  afterEach(() => {
    delete process.env.META_ACCESS_TOKEN;
    delete process.env.ENABLE_LIVE_INGESTION;
    delete process.env.DATABASE_URL;
  });

  test("reports disabled / unconfigured honestly without touching a database", async () => {
    const { runLiveIngestionJob } = await import("@/lib/ingestion/live-run");
    expect((await runLiveIngestionJob()).status).toBe("disabled_flag");
    process.env.ENABLE_LIVE_INGESTION = "true";
    expect((await runLiveIngestionJob()).status).toBe("awaiting_configuration");
  });

  test("hourly idempotency slots", async () => {
    const { hourSlot } = await import("@/lib/ingestion/live-run");
    expect(hourSlot(at("2026-12-01T12:59:59Z"))).toBe("2026-12-01T12");
    expect(hourSlot(weekFromId("2026-W49").startUtc)).toBe("2026-11-30T00");
  });
});

describe("POST /api/cron/ingest in live mode", () => {
  const secret = "s".repeat(32);
  const call = async (body?: string) => {
    const { POST } = await import("@/app/api/cron/ingest/route");
    return POST(new Request("http://127.0.0.1/api/cron/ingest", { method: "POST", headers: { authorization: `Bearer ${secret}` }, body }));
  };
  afterEach(() => {
    delete process.env.CR4TES_MODE;
    delete process.env.CRON_INTERNAL_SECRET;
    delete process.env.ENABLE_LIVE_INGESTION;
  });

  test("409 when the flag is off, 503 when the database is not configured, 400 on a bad body", async () => {
    process.env.CR4TES_MODE = "live";
    process.env.CRON_INTERNAL_SECRET = secret;
    expect((await call()).status).toBe(409);
    process.env.ENABLE_LIVE_INGESTION = "true";
    const r = await call(JSON.stringify({ force: true }));
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ mode: "live", status: "awaiting_configuration" });
    expect((await call(JSON.stringify({ force: "yes", extra: 1 }))).status).toBe(400);
  });
});

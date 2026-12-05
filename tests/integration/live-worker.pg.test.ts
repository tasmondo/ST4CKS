/**
 * Live ingestion worker against a real Postgres with the real migrations.
 * The fictional demo shops and sources are loaded as *live* rows, and the
 * fixture fetcher stands in for HTTP, so the run is deterministic.
 * Skipped unless CR4TES_TEST_DATABASE_URL is set (see tests/integration/pg.ts).
 */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import path from "node:path";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import type { DiscoverySource, RecordShop } from "@/types/domain";
import { createFixtureFetcher } from "@/providers/sources/fixture-fetcher";
import { runLiveIngestion, type LiveIngestionReport } from "@/features/ingestion/live-worker";
import { PostgresIngestionStore } from "@/lib/database/ingestion-store";
import { toUuid } from "@/lib/database/ids";
import { weekFromId } from "@/features/discovery/week";
import { ADMIN_URL, createTestDatabase } from "./pg";

const FIX = path.resolve(import.meta.dirname, "../../fixtures/demo");
const shops = JSON.parse(readFileSync(path.join(FIX, "shops.json"), "utf8")) as RecordShop[];
const sources = JSON.parse(readFileSync(path.join(FIX, "sources.json"), "utf8")) as DiscoverySource[];
const demo = JSON.parse(readFileSync(path.resolve(FIX, "../generated/demo-catalog.json"), "utf8")) as {
  crates: Array<{ weekId: string; items: Array<{ releaseId: string; displayRank: number }> }>;
  releases: Array<{ id: string; title: string }>;
};

const shopUuid = (id: string) => toUuid(`test-shop:${id}`);
const srcUuid = (id: string) => toUuid(`test-src:${id}`);
const sundayLate = (week: string) => new Date(weekFromId(week).endUtc.getTime() - 3600_000);

describe.skipIf(!ADMIN_URL)("live ingestion worker (Postgres)", () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let sql: postgres.Sql;
  let store: PostgresIngestionStore;
  let snapshot = "2026-W47";
  const fixture = createFixtureFetcher(path.join(FIX, "sources"));
  const origIdBySource = new Map(sources.map((s) => [srcUuid(s.id), s.id]));
  const run = (now: Date, force = false) =>
    runLiveIngestion({
      store,
      now,
      force,
      fetcherFor: () => (url, init) => fixture(url.replace("{week}", snapshot), init),
    });
  const reports: LiveIngestionReport[] = [];

  beforeAll(async () => {
    process.env.ENABLE_META_INGESTION = "true"; // the fictional Instagram fixtures stand in for Graph API responses
    db = await createTestDatabase("cr4tes_worker_test");
    sql = postgres(db.url, { max: 2, onnotice: () => {} });
    for (const s of shops)
      await sql`insert into public.record_shops (id, name, location, region, website, independence_status, genre_specialisms, active_status, origin)
                values (${shopUuid(s.id)}, ${s.name}, ${s.town}, ${s.region}, ${s.website}, ${s.independenceStatus}, ${s.genreSpecialisms}, ${s.activeStatus}, 'live')`;
    for (const s of sources)
      await sql`insert into public.discovery_sources (id, shop_id, adapter_type, endpoint, configuration, allowed_domains, permission_status, enabled, refresh_interval, source_quality, origin)
                values (${srcUuid(s.id)}, ${shopUuid(s.shopId)}, ${s.adapterType}, ${s.endpoint}, ${sql.json(s.configuration as postgres.JSONValue)}, ${["demo-shop.invalid"]}, ${s.permissionStatus}, ${s.enabled}, make_interval(mins => ${s.refreshIntervalMinutes}), ${s.sourceQuality}, 'live')`;
    store = new PostgresIngestionStore(postgres(db.url, { max: 4, prepare: false, onnotice: () => {} }));
  }, 60_000);

  afterAll(async () => {
    delete process.env.ENABLE_META_INGESTION;
    await store?.close();
    await sql?.end();
    await db?.drop();
  });

  test("week by week: stores posts, isolates a failing source, publishes each closed week once", async () => {
    for (const [i, week] of ["2026-W47", "2026-W48", "2026-W49"].entries()) {
      snapshot = week;
      const r = await run(sundayLate(week));
      reports.push(r);
      expect(r.postsStored).toBeGreaterThan(0);
      // The previous closed week is published on the following Sunday's run (its Monday 09:00 target has passed).
      if (i === 0) expect(r.persist.published).toEqual([]);
      else expect(r.persist.published.map((p) => [p.week, p.status, p.version])).toEqual([[["2026-W47", "2026-W48"][i - 1], "published", 1]]);
    }
    // DISC-11: the W48 snapshot of one JSON-LD source returns HTTP 503; the others still ran.
    const w48 = reports[1]!.sources;
    const failing = w48.find((s) => origIdBySource.get(s.sourceId) === "src_furnace_website_jsonld")!;
    expect(failing.status).toBe("error");
    expect(w48.filter((s) => s.status === "ok").length).toBeGreaterThanOrEqual(12);
    // Disabled / unreviewed source is never retrieved.
    expect(w48.some((s) => origIdBySource.get(s.sourceId) === sources.find((x) => !x.enabled)!.id)).toBe(false);

    // Monday 10:00 after W49 (past the 09:00 target): sources are due again (6 h interval) but return
    // nothing new; W49 is published.
    const mon = new Date(weekFromId("2026-W50").startUtc.getTime() + 10 * 3600_000);
    const r4 = await run(mon);
    expect(r4.postsStored).toBe(0);
    expect(r4.persist.published.map((p) => [p.week, p.status])).toEqual([["2026-W49", "published"]]);
  }, 120_000);

  test("published crates match the demo pipeline's crates (same posts, same rules)", async () => {
    const titleById = new Map(demo.releases.map((r) => [r.id, r.title]));
    for (const week of ["2026-W47", "2026-W48", "2026-W49"]) {
      const rows = await sql`
        select r.title, ci.display_rank from public.weekly_crates c
          join public.discovery_weeks w on w.id = c.discovery_week_id
          join public.crate_items ci on ci.crate_id = c.id join public.releases r on r.id = ci.release_id
         where w.week_key = ${week} and c.is_current_version order by ci.display_rank`;
      const expected = demo.crates.find((c) => c.weekId === week)!.items.sort((a, b) => a.displayRank - b.displayRank).map((i) => titleById.get(i.releaseId));
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.map((r) => r.title)).toEqual(expected);
    }
  });

  test("re-running is idempotent (DISC-02, DISC-10)", async () => {
    const count = async () => (await sql`
      select (select count(*) from public.source_posts)::int as posts, (select count(*) from public.releases)::int as releases,
             (select count(*) from public.weekly_crates)::int as crates, (select count(*) from public.review_queue)::int as review,
             (select count(*) from public.discovery_evidence)::int as evidence`)[0]!;
    const before = await count();
    snapshot = "2026-W49";
    const r = await run(new Date(weekFromId("2026-W50").startUtc.getTime() + 11 * 3600_000), true);
    expect(r.postsStored).toBe(0);
    expect(r.persist.published).toEqual([]); // nothing left to publish
    expect(r.persist.reviewItemsAdded).toBe(0);
    expect(await count()).toEqual(before);
  }, 60_000);

  test("source state: conditional-GET validators, health and run history are recorded", async () => {
    const [ok] = await sql`select etag, operational_status, last_successful_ingestion from public.discovery_sources where id = ${srcUuid("src_brackwater_rss")}`;
    expect(ok!.etag).toBe('"2026-W49"');
    expect(ok!.operational_status).toBe("healthy");
    expect(ok!.last_successful_ingestion).not.toBeNull();
    const [bad] = await sql`select status, error_summary, retryable from public.ingestion_runs where source_id = ${srcUuid("src_furnace_website_jsonld")} and status = 'error'`;
    expect(bad!.retryable).toBe(true);
    expect(bad!.error_summary).toMatch(/503/);
  });

  test("published live data is readable through RLS by anonymous users; drafts are not", async () => {
    await sql.begin(async (tx) => {
      await tx`set local role anon`;
      const weeks = await tx`select week_key from public.weekly_crates c join public.discovery_weeks w on w.id = c.discovery_week_id`;
      expect(weeks.map((w) => w.week_key).sort()).toEqual(["2026-W47", "2026-W48", "2026-W49"]);
      const [pc] = await tx`select count(*)::int as n from public.weekly_playlist_candidates`;
      expect(pc!.n).toBeGreaterThanOrEqual(90);
      const runs = await tx`select count(*)::int as n from public.ingestion_runs`;
      expect(runs[0]!.n).toBe(0); // operational data stays admin-only
    });
  });

  test("job queue: one job per slot, claimed once, completed", async () => {
    expect(await store.enqueueJob("ingest", "ingest:test-slot")).toBe(true);
    expect(await store.enqueueJob("ingest", "ingest:test-slot")).toBe(false);
    const job = await store.claimJob("worker-a", "ingest", 10);
    expect(job).not.toBeNull();
    expect(await store.claimJob("worker-b", "ingest", 10)).toBeNull();
    await store.completeJob(job!.id, "worker-a");
    const [j] = await sql`select status from public.jobs where id = ${job!.id}`;
    expect(j!.status).toBe("succeeded");
  });

  test("only one worker runs at a time", async () => {
    let inner: string | null = "unset";
    const outer = await store.withExclusiveRun(async () => {
      inner = await store.withExclusiveRun(async () => "second");
      return "first";
    });
    expect(outer).toBe("first");
    expect(inner).toBeNull();
  });
});

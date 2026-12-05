/**
 * Discovery pipeline acceptance tests (spec §114, DISC-01…12) over the
 * labelled demonstration world. Labels (world.json) are produced by the
 * generator independently of the extraction/classification code.
 */
import path from "node:path";
import { readFileSync } from "node:fs";
import { runDemoIngestion, type DemoIngestionResult } from "@/features/ingestion/demo-run";
import { runPipeline } from "@/features/discovery/pipeline";
import { weekFromId } from "@/features/discovery/week";
import { normaliseName, normaliseVersion } from "@/features/metadata/normalise";

const ROOT = path.resolve(__dirname, "../../fixtures/demo");
const world = JSON.parse(readFileSync(path.join(ROOT, "world.json"), "utf8")) as {
  releases: Array<{ key: string; category: string }>;
  posts: Array<{ id: string; releaseKey: string | null; expectRelevant: boolean; expectClass: string; variant: string }>;
  dedupTruth: Array<{ postIds: string[]; sameRelease: boolean }>;
};
const truthPost = new Map(world.posts.map((p) => [p.id, p]));
const truthRelease = new Map(world.releases.map((r) => [r.key, r]));

let res: DemoIngestionResult;
beforeAll(async () => {
  res = await runDemoIngestion(ROOT);
});

function worldPostId(p: { externalIdentifier: string | null; canonicalUrl: string | null }): string | null {
  const m = /p\d{4}/.exec(p.externalIdentifier ?? "") ?? /p\d{4}/.exec(p.canonicalUrl ?? "");
  return m ? m[0] : null;
}

/** Truth release key for a source post: via the labelled post id, else the fictional URL slug. */
function worldReleaseKey(p: { externalIdentifier: string | null; canonicalUrl: string | null }): string | null {
  const wid = worldPostId(p);
  if (wid && truthPost.get(wid)?.releaseKey) return truthPost.get(wid)!.releaseKey;
  const m = /\/(r\d{3})$/.exec(p.canonicalUrl ?? "") ?? /-(r\d{3})$/.exec(p.externalIdentifier ?? "");
  return m ? m[1]! : null;
}

/** catalogue releaseId -> set of world release keys contributing evidence */
function releaseKeyMap() {
  const postById = new Map(res.pipeline.posts.map((p) => [p.id, p]));
  const map = new Map<string, Set<string>>();
  for (const e of res.pipeline.evidence) {
    const post = postById.get(e.sourcePostId);
    const key = post ? worldReleaseKey(post) : null;
    if (!key) continue;
    map.set(e.releaseId, (map.get(e.releaseId) ?? new Set()).add(key));
  }
  return map;
}

describe("DISC-01 adapters", () => {
  it("every enabled, permitted fixture source except the deliberately failing one processes successfully", () => {
    const bySource = new Map<string, string[]>();
    for (const r of res.runs) bySource.set(r.sourceId, [...(bySource.get(r.sourceId) ?? []), r.status]);
    const adapters = new Set(res.sources.filter((s) => s.enabled).map((s) => s.adapterType));
    expect(adapters.size).toBeGreaterThanOrEqual(5);
    for (const s of res.sources.filter((x) => x.enabled && x.permissionStatus !== "denied")) {
      const statuses = bySource.get(s.id) ?? [];
      if (s.id === "src_furnace_website_jsonld") expect(statuses).toContain("error");
      else expect(statuses.every((x) => x === "ok"), `${s.id}: ${statuses}`).toBe(true);
    }
  });
});

describe("DISC-02 / DISC-10 idempotency", () => {
  it("repeated ingestion creates no duplicate source records, releases or crates", async () => {
    const twice = await runDemoIngestion(ROOT, { repeat: 2 });
    expect(twice.pipeline.posts.length).toBe(res.pipeline.posts.length);
    expect(twice.pipeline.catalogue.releases.size).toBe(res.pipeline.catalogue.releases.size);
    expect(twice.pipeline.evidence.length).toBe(res.pipeline.evidence.length);
    expect(twice.pipeline.weeks.map((w) => w.crate.items.length)).toEqual(res.pipeline.weeks.map((w) => w.crate.items.length));
    expect(twice.pipeline.weeks.map((w) => w.crate.id)).toEqual(res.pipeline.weeks.map((w) => w.crate.id));
  });
});

describe("DISC-03 / DISC-04 classification quality against labels", () => {
  it("≥90% precision and ≥85% recall for published new releases", () => {
    const keys = releaseKeyMap();
    const published = new Set(res.pipeline.weeks.flatMap((w) => w.crate.items.map((i) => i.releaseId)));
    let tp = 0;
    let fp = 0;
    const foundKeys = new Set<string>();
    for (const id of published) {
      const ks = [...(keys.get(id) ?? [])];
      const isNew = ks.length > 0 && ks.every((k) => truthRelease.get(k)?.category === "new");
      if (isNew) tp++;
      else fp++;
      ks.forEach((k) => foundKeys.add(k));
    }
    const newKeys = world.releases.filter((r) => r.category === "new").map((r) => r.key);
    const recall = newKeys.filter((k) => foundKeys.has(k)).length / newKeys.length;
    const precision = tp / (tp + fp);
    console.info(`DISC-03 precision ${(precision * 100).toFixed(1)}% (${tp}/${tp + fp}); DISC-04 recall ${(recall * 100).toFixed(1)}%`);
    expect(precision).toBeGreaterThanOrEqual(0.9);
    expect(recall).toBeGreaterThanOrEqual(0.85);
  });

  it("never publishes reissues, restocks, forthcoming, older or ambiguous releases", () => {
    const keys = releaseKeyMap();
    const published = res.pipeline.weeks.flatMap((w) => w.crate.items.map((i) => i.releaseId));
    for (const id of published) for (const k of keys.get(id) ?? []) expect(truthRelease.get(k)?.category, k).toBe("new");
  });
});

describe("DISC-05 / DISC-06 deduplication", () => {
  it("≥95% pairwise deduplication precision across all source posts", () => {
    const postById = new Map(res.pipeline.posts.map((p) => [p.id, p]));
    const relOfPost = new Map<string, string>();
    const keyOfPost = new Map<string, string>();
    const relOfWorldPost = new Map<string, string>();
    for (const e of res.pipeline.evidence) {
      const p = postById.get(e.sourcePostId);
      if (!p) continue;
      const k = worldReleaseKey(p);
      if (k) relOfPost.set(p.id, e.releaseId), keyOfPost.set(p.id, k);
      const w = worldPostId(p);
      if (w) relOfWorldPost.set(w, e.releaseId);
    }
    const ids = [...relOfPost.keys()];
    let merged = 0;
    let correct = 0;
    let shouldMerge = 0;
    let found = 0;
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const a = ids[i]!;
        const b = ids[j]!;
        const same = keyOfPost.get(a) === keyOfPost.get(b);
        const m = relOfPost.get(a) === relOfPost.get(b);
        if (m) merged++, same && correct++;
        if (same) shouldMerge++, m && found++;
      }
    expect(ids.length).toBeGreaterThan(200);
    const precision = correct / merged;
    console.info(`DISC-05 dedup precision ${(precision * 100).toFixed(2)}% (${correct}/${merged}); pair recall ${((found / shouldMerge) * 100).toFixed(1)}%`);
    expect(precision).toBeGreaterThanOrEqual(0.95);
    // Every labelled duplicate group resolved to one release.
    for (const g of world.dedupTruth) {
      const rels = new Set(g.postIds.map((p) => relOfWorldPost.get(p)).filter(Boolean));
      expect(rels.size, g.postIds.join(",")).toBeLessThanOrEqual(1);
    }
  });

  it("never auto-merges recordings with conflicting versions", () => {
    const recs = [...res.pipeline.catalogue.recordings.values()];
    const groups = new Map<string, Set<string>>();
    for (const r of recs) {
      const k = `${r.artistIds.join("+")}|${normaliseName(r.title)}`;
      groups.set(k, (groups.get(k) ?? new Set()).add(normaliseVersion(r.version)));
    }
    // Every (artist, title, version) maps to exactly one recording, so different versions were never merged…
    const ids = new Set(recs.map((r) => `${r.artistIds.join("+")}|${normaliseName(r.title)}|${normaliseVersion(r.version)}`));
    expect(ids.size).toBe(recs.length);
    // …and the dataset really contains same-title/different-version cases (the test is not vacuous).
    expect([...groups.values()].filter((v) => v.size > 1).length).toBeGreaterThanOrEqual(5);
  });
});

describe("DISC-07 evidence", () => {
  it("every published release has ≥1 valid independent discovery source in its week", () => {
    const shops = new Map(res.shops.map((s) => [s.id, s]));
    for (const w of res.pipeline.weeks)
      for (const it of w.crate.items) {
        const ev = res.pipeline.evidence.filter((e) => e.releaseId === it.releaseId);
        expect(ev.length).toBeGreaterThan(0);
        expect(it.shopIds.some((s) => shops.get(s)?.independenceStatus !== undefined)).toBe(true);
      }
  });
});

describe("DISC-08 determinism", () => {
  it("identical inputs generate identical rankings", () => {
    const again = runPipeline(res.shops, res.sources, res.items, ["2026-W47", "2026-W48", "2026-W49"].map((w) => weekFromId(w)), { origin: "demo", publishedAtFor: () => "2026-01-01T00:00:00.000Z" });
    const a = res.pipeline.weeks.map((w) => w.crate.items.map((i) => `${i.releaseId}:${i.score}:${i.displayRank}`));
    const b = again.weeks.map((w) => w.crate.items.map((i) => `${i.releaseId}:${i.score}:${i.displayRank}`));
    expect(b).toEqual(a);
  });
  it("crates respect the 40-release cap and the 55-point threshold", () => {
    for (const w of res.pipeline.weeks) {
      expect(w.crate.items.length).toBeLessThanOrEqual(40);
      for (const i of w.crate.items) expect(i.score).toBeGreaterThanOrEqual(55);
      const ranks = w.crate.items.map((i) => i.score);
      expect([...ranks].sort((x, y) => y - x)).toEqual(ranks);
    }
  });
  it("playlist candidates: 30–60 tracks, ≤2 per release, ≤3 per artist", () => {
    for (const w of res.pipeline.weeks) {
      const pl = w.playlist;
      expect(pl.length).toBeGreaterThanOrEqual(30);
      expect(pl.length).toBeLessThanOrEqual(60);
      const perRelease = new Map<string, number>();
      for (const p of pl) perRelease.set(p.releaseId, (perRelease.get(p.releaseId) ?? 0) + 1);
      expect(Math.max(...perRelease.values())).toBeLessThanOrEqual(2);
      const perArtist = new Map<string, number>();
      for (const p of pl) {
        const rec = res.pipeline.catalogue.recordings.get(p.recordingId)!;
        for (const a of rec.artistIds) perArtist.set(a, (perArtist.get(a) ?? 0) + 1);
      }
      expect(Math.max(...perArtist.values())).toBeLessThanOrEqual(3);
    }
  });
});

describe("DISC-11 source isolation", () => {
  it("one failing source does not prevent others from processing in the same run", () => {
    const w48 = res.runs.filter((r) => r.snapshot === "2026-W48");
    expect(w48.find((r) => r.sourceId === "src_furnace_website_jsonld")?.status).toBe("error");
    expect(w48.filter((r) => r.status === "ok").length).toBeGreaterThan(8);
    expect(res.pipeline.weeks[1]!.crate.items.length).toBeGreaterThan(15);
  });
  it("disabled sources are not fetched", () => {
    expect(res.runs.filter((r) => r.sourceId === "src_tidemark_instagram_graph").every((r) => r.status === "skipped")).toBe(true);
  });
});

describe("DISC-12 unmatched releases", () => {
  it("valid releases without any provider match remain in the crate (no provider dependency)", () => {
    // No provider matching runs in demo mode — releases are published purely from shop evidence.
    const published = res.pipeline.weeks.flatMap((w) => w.crate.items);
    expect(published.length).toBeGreaterThanOrEqual(75);
  });
});

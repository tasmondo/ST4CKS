/**
 * Deterministic demonstration ingestion, without I/O: fixture sources →
 * real adapters → real pipeline. The caller supplies shops, sources and a
 * fetcher: `demo-run.ts` reads them from disk; the standalone demo bundles
 * them and runs this in the browser.
 */
import type { DiscoverySource, NormalisedSourceItem, RecordShop } from "@/types/domain";
import type { Fetcher } from "@/providers/sources/adapters";
import { ingestSources, type IngestionRunRecord } from "./runner";
import { runPipeline, type PipelineResult } from "@/features/discovery/pipeline";
import { weekFromId, publicationTarget } from "@/features/discovery/week";

export const DEMO_WEEK_IDS = ["2026-W47", "2026-W48", "2026-W49"];

export interface DemoIngestionResult {
  shops: RecordShop[];
  sources: DiscoverySource[];
  items: NormalisedSourceItem[];
  runs: IngestionRunRecord[];
  pipeline: PipelineResult;
}

export interface DemoIngestionOptions {
  repeat?: number;
  /** Admin "enabled" overrides (demo simulation). Permission status still applies: enabling a denied source doesn't make it retrievable. */
  enabledOverrides?: Record<string, boolean>;
}

export async function runDemoIngestionFrom(input: { shops: RecordShop[]; sources: DiscoverySource[]; fetcher: Fetcher }, opts: DemoIngestionOptions = {}): Promise<DemoIngestionResult> {
  const { shops, fetcher } = input;
  const overrides = opts.enabledOverrides ?? {};
  const sources = input.sources.map((s) => (s.id in overrides ? { ...s, enabled: overrides[s.id]! } : s));
  const items: NormalisedSourceItem[] = [];
  const runs: IngestionRunRecord[] = [];
  const weeks = DEMO_WEEK_IDS.map((id) => weekFromId(id));
  for (let pass = 0; pass < (opts.repeat ?? 1); pass++) {
    for (const w of weeks) {
      // Fixed "retrieval" time: Sunday 23:00 UTC of each week (deterministic).
      const now = new Date(w.endUtc.getTime() - 60 * 60 * 1000);
      const out = await ingestSources(sources, {
        fetcher,
        now,
        snapshot: w.id,
        endpointFor: (s) => s.endpoint.replace("{week}", w.id),
      });
      items.push(...out.items);
      runs.push(...out.runs);
    }
  }
  const pipeline = runPipeline(shops, sources, items, weeks, {
    origin: "demo",
    publishedAtFor: (w) => publicationTarget(w).toISOString(),
  });
  return { shops, sources, items, runs, pipeline };
}

export interface DemoIngestionSummary {
  mode: "demo";
  simulated: true;
  persisted: false;
  sources: Array<{ sourceId: string; ok: number; skipped: number; failed: number; items: number; lastError: string | null }>;
  runs: number;
  items: number;
  stats: PipelineResult["stats"];
  crates: Array<{ weekId: string; releases: number; playlist: number }>;
  review: number;
}

/** Per-source summary of a demo run, as shown by the simulated admin's "Run ingestion now". */
export function summariseDemoIngestion(r: DemoIngestionResult): DemoIngestionSummary {
  const bySource = new Map<string, DemoIngestionSummary["sources"][number]>();
  for (const run of r.runs) {
    const e = bySource.get(run.sourceId) ?? { sourceId: run.sourceId, ok: 0, skipped: 0, failed: 0, items: 0, lastError: null };
    if (run.status === "ok" || run.status === "not_modified") e.ok++;
    else if (run.status === "skipped") e.skipped++;
    else e.failed++;
    e.items += run.itemCount;
    if (run.error) e.lastError = run.error;
    bySource.set(run.sourceId, e);
  }
  return {
    mode: "demo",
    simulated: true,
    persisted: false,
    sources: [...bySource.values()],
    runs: r.runs.length,
    items: r.items.length,
    stats: r.pipeline.stats,
    crates: r.pipeline.weeks.map((w) => ({ weekId: w.week.id, releases: w.crate.items.length, playlist: w.playlist.length })),
    review: r.pipeline.review.length,
  };
}

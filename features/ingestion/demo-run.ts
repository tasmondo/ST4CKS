/**
 * Deterministic demonstration ingestion: weekly fixture snapshots → real
 * adapters → real pipeline. Server/script/test-only.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { DiscoverySource, NormalisedSourceItem, RecordShop } from "@/types/domain";
import { createFixtureFetcher } from "@/providers/sources/fixture-fetcher";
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

export async function runDemoIngestion(fixturesRoot: string, opts: { repeat?: number; enabledOverrides?: Record<string, boolean> } = {}): Promise<DemoIngestionResult> {
  const shops = JSON.parse(readFileSync(path.join(fixturesRoot, "shops.json"), "utf8")) as RecordShop[];
  const overrides = opts.enabledOverrides ?? {};
  // Admin "enabled" overrides (demo simulation). Permission status still applies: enabling a denied source doesn't make it retrievable.
  const sources = (JSON.parse(readFileSync(path.join(fixturesRoot, "sources.json"), "utf8")) as DiscoverySource[]).map((s) => (s.id in overrides ? { ...s, enabled: overrides[s.id]! } : s));
  const fetcher = createFixtureFetcher(path.join(fixturesRoot, "sources"));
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

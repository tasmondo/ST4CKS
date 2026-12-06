/**
 * Deterministic demonstration ingestion from the fixture files on disk.
 * Server/script/test-only; the pure core is in `demo-core.ts`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { DiscoverySource, RecordShop } from "@/types/domain";
import { createFixtureFetcher } from "@/providers/sources/fixture-fetcher";
import { runDemoIngestionFrom, type DemoIngestionOptions, type DemoIngestionResult } from "./demo-core";

export { DEMO_WEEK_IDS, summariseDemoIngestion, type DemoIngestionResult, type DemoIngestionSummary } from "./demo-core";

export async function runDemoIngestion(fixturesRoot: string, opts: DemoIngestionOptions = {}): Promise<DemoIngestionResult> {
  const shops = JSON.parse(readFileSync(path.join(fixturesRoot, "shops.json"), "utf8")) as RecordShop[];
  const sources = JSON.parse(readFileSync(path.join(fixturesRoot, "sources.json"), "utf8")) as DiscoverySource[];
  return runDemoIngestionFrom({ shops, sources, fetcher: createFixtureFetcher(path.join(fixturesRoot, "sources")) }, opts);
}

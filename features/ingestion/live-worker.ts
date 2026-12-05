/**
 * Live ingestion worker: permitted sources → stored posts → pipeline over
 * the post window → catalogue, scores, review items and (when due) the
 * weekly crate, persisted through a store port.
 *
 * One run:
 *  1. Load live shops and sources (all of them: the pipeline needs disabled
 *     or denied sources too, so their old posts are excluded, not counted).
 *  2. Retrieve each enabled, permitted source whose refresh interval has
 *     elapsed (honouring Retry-After), isolated per source (DISC-11).
 *  3. Store new posts (duplicates are ignored by unique keys, DISC-02).
 *  4. Plan weeks: closed weeks not yet published (from the first unpublished
 *     week after the last published one) plus the open week.
 *  5. Run the deterministic pipeline on every stored post in the window.
 *  6. Persist everything idempotently; publish closed weeks whose Monday
 *     09:00 publication time has passed (DISC-10).
 */
import type { DiscoverySource, NormalisedSourceItem, RecordShop } from "@/types/domain";
import type { Fetcher } from "@/providers/sources/adapters";
import { runPipeline, type PipelineResult } from "@/features/discovery/pipeline";
import type { WeekWindow } from "@/features/discovery/week";
import { ingestSources, type IngestionRunRecord } from "./runner";
import { isSourceDue, planWeeks, POST_WINDOW_DAYS, type WeekPlan } from "./live-plan";

export interface LiveSource extends DiscoverySource {
  allowedDomains: string[];
  etag: string | null;
  lastModified: string | null;
  lastAttemptAt: string | null;
  retryAfter: string | null;
}

export interface PublishOutcome {
  week: string;
  status: "published" | "unchanged";
  version: number | null;
  releases: number;
}

export interface PersistReport {
  releases: number;
  evidence: number;
  reviewItemsAdded: number;
  published: PublishOutcome[];
}

/** Persistence port. The Postgres implementation lives in lib/database/ingestion-store.ts. */
export interface LiveIngestionStore {
  loadSources(): Promise<{ shops: RecordShop[]; sources: LiveSource[] }>;
  savePosts(items: NormalisedSourceItem[], now: Date): Promise<number>;
  recordRuns(runs: IngestionRunRecord[], jobId: string | null, now: Date): Promise<void>;
  publishedWeekIds(): Promise<Set<string>>;
  /** Start time of the earliest recorded live ingestion run, if any. */
  firstIngestionAt(): Promise<Date | null>;
  loadPosts(from: Date, to: Date): Promise<NormalisedSourceItem[]>;
  publishedReleaseKeysBefore(weekStart: Date): Promise<string[]>;
  persist(input: { result: PipelineResult; plan: WeekPlan; now: Date }): Promise<PersistReport>;
}

export interface LiveIngestionReport {
  startedAt: string;
  sources: Array<{ sourceId: string; status: IngestionRunRecord["status"] | "not_due"; items: number; detail: string | null }>;
  postsStored: number;
  postsInWindow: number;
  weeks: string[];
  persist: PersistReport;
  log: PipelineResult["log"];
}

export async function runLiveIngestion(o: {
  store: LiveIngestionStore;
  fetcherFor: (s: LiveSource) => Fetcher;
  now: Date;
  force?: boolean;
  jobId?: string | null;
}): Promise<LiveIngestionReport> {
  const { store, now } = o;
  const { shops, sources } = await store.loadSources();
  const activeShops = new Set(shops.filter((s) => s.activeStatus === "active").map((s) => s.id));

  const report: LiveIngestionReport["sources"] = [];
  const due: LiveSource[] = [];
  for (const s of sources) {
    if (!s.enabled || !activeShops.has(s.shopId)) continue; // never retrieved; not worth a run row
    const d = isSourceDue(s, now, o.force);
    if (d.due) due.push(s);
    else report.push({ sourceId: s.id, status: "not_due", items: 0, detail: d.reason });
  }

  const byId = new Map(sources.map((s) => [s.id, s]));
  const out = await ingestSources(due, {
    fetcherFor: (s) => o.fetcherFor(byId.get(s.id)!),
    now,
    snapshot: now.toISOString(),
    contextFor: (s) => ({ etag: byId.get(s.id)?.etag, lastModified: byId.get(s.id)?.lastModified }),
  });
  const postsStored = await store.savePosts(out.items, now);
  await store.recordRuns(out.runs, o.jobId ?? null, now);
  for (const r of out.runs) report.push({ sourceId: r.sourceId, status: r.status, items: r.itemCount, detail: r.error });

  const plan = planWeeks(now, await store.publishedWeekIds(), await store.firstIngestionAt());
  const from = new Date(Math.min(now.getTime() - POST_WINDOW_DAYS * 86_400_000, plan.weeks[0]!.startUtc.getTime() - 35 * 86_400_000));
  const items = await store.loadPosts(from, now);
  const previouslyPublished = await store.publishedReleaseKeysBefore(plan.weeks[0]!.startUtc);
  const result = runPipeline(shops, sources, items, plan.weeks, {
    origin: "live",
    previouslyPublished,
    publishedAtFor: () => now.toISOString(),
  });
  const persist = await store.persist({ result, plan, now });

  return {
    startedAt: now.toISOString(),
    sources: report.sort((a, b) => a.sourceId.localeCompare(b.sourceId)),
    postsStored,
    postsInWindow: items.length,
    weeks: plan.weeks.map((w: WeekWindow) => w.id),
    persist,
    log: result.log,
  };
}

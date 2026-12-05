/**
 * Server-side composition of the live ingestion worker: configuration,
 * per-source SSRF-guarded fetchers, the job queue and the run lock.
 * Used by POST /api/cron/ingest and `npm run ingest:live`.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { flags, serverConfig } from "@/lib/config/env";
import { PostgresIngestionStore } from "@/lib/database/ingestion-store";
import { runLiveIngestion, type LiveIngestionReport, type LiveSource } from "@/features/ingestion/live-worker";
import { redactSecrets } from "@/lib/security/sanitize";
import { createLiveFetcher } from "./live-fetcher";

const USER_AGENT = "CR4TES-ingestion/0.1 (+permitted-sources-only)";
const LEASE_MINUTES = 15;

export type LiveRunOutcome =
  | { status: "disabled_flag" | "awaiting_configuration"; detail: string }
  | { status: "idle"; detail: string }
  | { status: "busy"; detail: string; jobId: string }
  | { status: "succeeded"; jobId: string; report: LiveIngestionReport }
  | { status: "failed"; jobId: string; error: string };

export function liveFetcherFor(source: LiveSource) {
  const headers: Record<string, string> = {};
  // Official Graph API only: the token travels in a header, never in a stored URL.
  if (source.adapterType === "instagram_graph" && serverConfig.meta.accessToken) headers.authorization = `Bearer ${serverConfig.meta.accessToken}`;
  return createLiveFetcher({ allowlist: source.allowedDomains, headers, userAgent: USER_AGENT });
}

/** Hourly idempotency slot, so overlapping schedulers enqueue one job per hour. */
export function hourSlot(now: Date): string {
  return now.toISOString().slice(0, 13);
}

export async function runLiveIngestionJob(opts: { now?: Date; force?: boolean; owner?: string } = {}): Promise<LiveRunOutcome> {
  if (!flags.liveIngestion) return { status: "disabled_flag", detail: "ENABLE_LIVE_INGESTION is not true." };
  if (!serverConfig.databaseUrl) return { status: "awaiting_configuration", detail: "DATABASE_URL (server-only Postgres connection) is not set." };
  const now = opts.now ?? new Date();
  const owner = opts.owner ?? `worker-${randomUUID()}`;
  const store = PostgresIngestionStore.fromUrl(serverConfig.databaseUrl);
  try {
    await store.enqueueJob("ingest", `ingest:${hourSlot(now)}${opts.force ? `:force:${now.getTime()}` : ""}`, { force: !!opts.force });
    const job = await store.claimJob(owner, "ingest", LEASE_MINUTES);
    if (!job) return { status: "idle", detail: "No ingestion job is due (this hour's job already ran or is running)." };
    try {
      const report = await store.withExclusiveRun(() => runLiveIngestion({ store, fetcherFor: liveFetcherFor, now, force: job.payload.force === true, jobId: job.id }));
      if (!report) {
        await store.failJob(job.id, owner, "Another ingestion run holds the lock", true);
        return { status: "busy", detail: "Another ingestion run is in progress; the job will be retried.", jobId: job.id };
      }
      await store.completeJob(job.id, owner);
      return { status: "succeeded", jobId: job.id, report };
    } catch (e) {
      const error = redactSecrets(e instanceof Error ? e.message : String(e));
      await store.failJob(job.id, owner, error, true);
      return { status: "failed", jobId: job.id, error };
    }
  } finally {
    await store.close();
  }
}

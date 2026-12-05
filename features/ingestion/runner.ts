/**
 * Ingestion run orchestration: runs each enabled source through its adapter
 * in isolation so one failing source never blocks the others (DISC-11).
 */
import type { DiscoverySource, NormalisedSourceItem } from "@/types/domain";
import { ADAPTERS, type Fetcher, type RetrievalStatus } from "@/providers/sources/adapters";
import { redactSecrets } from "@/lib/security/sanitize";

export interface IngestionRunRecord {
  id: string;
  sourceId: string;
  snapshot: string;
  startedAt: string;
  status: RetrievalStatus | "skipped" | "invalid_config";
  itemCount: number;
  error: string | null;
  retryable: boolean;
  /** Conditional-request validators returned by the source (live runs persist these). */
  etag?: string | null;
  lastModified?: string | null;
  retryAfterSeconds?: number;
}

export interface IngestionOutcome {
  items: NormalisedSourceItem[];
  runs: IngestionRunRecord[];
}

export async function ingestSources(
  sources: DiscoverySource[],
  opts: {
    fetcher?: Fetcher;
    /** Per-source fetcher (live: SSRF-guarded fetch bound to the source's allowlist). Takes precedence over `fetcher`. */
    fetcherFor?: (s: DiscoverySource) => Fetcher;
    now: Date;
    snapshot: string;
    endpointFor?: (s: DiscoverySource) => string;
    /** Stored validators for conditional GET (ETag / Last-Modified). */
    contextFor?: (s: DiscoverySource) => { etag?: string | null; lastModified?: string | null };
  },
): Promise<IngestionOutcome> {
  const items: NormalisedSourceItem[] = [];
  const runs: IngestionRunRecord[] = [];
  for (const source of [...sources].sort((a, b) => a.id.localeCompare(b.id))) {
    const run: IngestionRunRecord = {
      id: `run_${source.id}_${opts.snapshot}`,
      sourceId: source.id,
      snapshot: opts.snapshot,
      startedAt: opts.now.toISOString(),
      status: "skipped",
      itemCount: 0,
      error: null,
      retryable: false,
    };
    const adapter = ADAPTERS[source.adapterType];
    const perm = adapter.verifyPermission(source);
    if (!perm.ok) {
      run.error = perm.reason;
      runs.push(run);
      continue;
    }
    const configErrors = adapter.validateConfig(source);
    if (configErrors.length) {
      run.status = "invalid_config";
      run.error = configErrors.join("; ");
      runs.push(run);
      continue;
    }
    try {
      const endpoint = opts.endpointFor ? opts.endpointFor(source) : source.endpoint;
      const fetcher = opts.fetcherFor ? opts.fetcherFor(source) : opts.fetcher;
      if (!fetcher) throw new Error("No fetcher configured");
      const result = await adapter.retrieve({ ...source, endpoint }, { fetcher, now: opts.now, ...opts.contextFor?.(source) });
      run.status = result.status;
      run.etag = result.etag ?? null;
      run.lastModified = result.lastModified ?? null;
      if (result.retryAfterSeconds) run.retryAfterSeconds = result.retryAfterSeconds;
      run.itemCount = result.items.length;
      run.error = result.error ? redactSecrets(result.error) : null;
      run.retryable = !!result.retryable;
      items.push(...result.items);
    } catch (e) {
      run.status = "error";
      run.error = redactSecrets(e instanceof Error ? e.message : String(e));
      run.retryable = true;
    }
    runs.push(run);
  }
  return { items, runs };
}

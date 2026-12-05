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
}

export interface IngestionOutcome {
  items: NormalisedSourceItem[];
  runs: IngestionRunRecord[];
}

export async function ingestSources(
  sources: DiscoverySource[],
  opts: { fetcher: Fetcher; now: Date; snapshot: string; endpointFor?: (s: DiscoverySource) => string },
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
      const result = await adapter.retrieve({ ...source, endpoint }, { fetcher: opts.fetcher, now: opts.now });
      run.status = result.status;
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

import "server-only";
import { runDemoIngestion } from "@/features/ingestion/demo-run";
import type { AdminData } from "@/components/admin/admin-data";

/** Re-runs the real pipeline over the demo fixtures to surface catalogue-level duplicate decisions. */
export async function demoDuplicates(fixturesRoot: string): Promise<AdminData["duplicates"]> {
  const res = await runDemoIngestion(fixturesRoot);
  const cat = res.pipeline.catalogue;
  const title = (id: string) => cat.releases.get(id)?.title ?? cat.recordings.get(id)?.title ?? id;
  return { postsSkipped: res.pipeline.stats.duplicatePostsSkipped, cases: res.pipeline.duplicates.map((d) => ({ kind: d.kind, titles: d.candidateIds.map(title), reason: d.reason })) };
}


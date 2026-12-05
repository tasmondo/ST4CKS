/**
 * Run one live ingestion job outside the web server (e.g. a scheduled
 * container or CI job), avoiding serverless time limits.
 *
 *   npm run ingest:live            # this hour's job, due sources only
 *   npm run ingest:live -- --force # retrieve every enabled source now
 *
 * Reads configuration from the environment (and .env.local if present).
 * Requires ENABLE_LIVE_INGESTION=true and DATABASE_URL.
 */
import { runLiveIngestionJob } from "@/lib/ingestion/live-run";

async function main() {
  const outcome = await runLiveIngestionJob({ force: process.argv.includes("--force") });
  console.log(JSON.stringify(outcome, null, 2));
  process.exitCode = outcome.status === "succeeded" || outcome.status === "idle" ? 0 : 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});

import { NextResponse } from "next/server";
import path from "node:path";
import { flags, getMode, serverConfig } from "@/lib/config/env";
import { verifyCronSecret } from "@/lib/security/cron";
import { runDemoIngestion } from "@/features/ingestion/demo-run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Scheduled ingestion entry point (Supabase Cron / Vercel Cron → HTTPS with bearer secret).
 * Demo mode: dry-runs the deterministic fixture pipeline and reports counts (nothing is persisted).
 * Live mode: only runs when ENABLE_LIVE_INGESTION=true and the database is configured.
 */
export async function POST(req: Request) {
  if (!verifyCronSecret(req.headers.get("authorization"), serverConfig.cronSecret)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  if (getMode() === "demo") {
    const r = await runDemoIngestion(path.join(process.cwd(), "fixtures/demo"));
    return NextResponse.json({
      mode: "demo",
      dryRun: true,
      runs: r.runs.length,
      failedRuns: r.runs.filter((x) => x.status === "error").length,
      published: r.pipeline.weeks.map((w) => ({ week: w.week.id, releases: w.crate.items.length })),
    });
  }
  if (!flags.liveIngestion) return NextResponse.json({ mode: "live", status: "disabled_flag" }, { status: 409 });
  return NextResponse.json({ mode: "live", status: "awaiting_configuration", detail: "Live ingestion worker requires SUPABASE_SERVICE_ROLE_KEY and permitted sources." }, { status: 503 });
}

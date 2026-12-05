import { NextResponse } from "next/server";
import path from "node:path";
import { z } from "zod";
import { getMode, serverConfig } from "@/lib/config/env";
import { verifyCronSecret } from "@/lib/security/cron";
import { runDemoIngestion } from "@/features/ingestion/demo-run";
import { runLiveIngestionJob } from "@/lib/ingestion/live-run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ force: z.boolean().optional() }).strict();

/**
 * Scheduled ingestion entry point (Supabase Cron / Vercel Cron → HTTPS with bearer secret).
 * Demo mode: dry-runs the deterministic fixture pipeline and reports counts (nothing is persisted).
 * Live mode: enqueues this hour's ingestion job and runs it (see lib/ingestion/live-run.ts).
 * Body (optional): {"force": true} retrieves every enabled source now, ignoring refresh intervals.
 */
export async function POST(req: Request) {
  if (!verifyCronSecret(req.headers.get("authorization"), serverConfig.cronSecret)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const text = await req.text();
  const parsed = Body.safeParse(text ? safeJson(text) : {});
  if (!parsed.success) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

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

  const outcome = await runLiveIngestionJob({ force: parsed.data.force });
  const status = { disabled_flag: 409, awaiting_configuration: 503, idle: 200, busy: 202, succeeded: 200, failed: 500 }[outcome.status];
  return NextResponse.json({ mode: "live", ...outcome }, { status });
}

function safeJson(t: string): unknown {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

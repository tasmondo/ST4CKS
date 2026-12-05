import { NextResponse } from "next/server";
import path from "node:path";
import { z } from "zod";
import { getMode } from "@/lib/config/env";
import { runDemoIngestion } from "@/features/ingestion/demo-run";

export const dynamic = "force-dynamic";

const SourceId = z.string().regex(/^[a-z0-9_-]{1,64}$/i);
const Body = z.object({ enabledOverrides: z.record(SourceId, z.boolean()).default({}) }).strict();

/**
 * Demo mode only: "Run ingestion now" for the simulated admin. Runs the real
 * adapters and pipeline over the fictional fixture sources, optionally with
 * sources switched on or off by the simulated admin, and returns a summary. Persists nothing and
 * fetches nothing from the network. Returns 404 in live mode.
 */
export async function POST(req: Request) {
  if (getMode() !== "demo") return NextResponse.json({ error: "not_found" }, { status: 404 });
  let raw: unknown = {};
  try {
    const text = await req.text();
    raw = text ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const r = await runDemoIngestion(path.join(process.cwd(), "fixtures/demo"), { enabledOverrides: parsed.data.enabledOverrides });
  const bySource = new Map<string, { sourceId: string; ok: number; skipped: number; failed: number; items: number; lastError: string | null }>();
  for (const run of r.runs) {
    const e = bySource.get(run.sourceId) ?? { sourceId: run.sourceId, ok: 0, skipped: 0, failed: 0, items: 0, lastError: null };
    if (run.status === "ok" || run.status === "not_modified") e.ok++;
    else if (run.status === "skipped") e.skipped++;
    else e.failed++;
    e.items += run.itemCount;
    if (run.error) e.lastError = run.error;
    bySource.set(run.sourceId, e);
  }
  return NextResponse.json({
    mode: "demo",
    simulated: true,
    persisted: false,
    sources: [...bySource.values()],
    runs: r.runs.length,
    items: r.items.length,
    stats: r.pipeline.stats,
    crates: r.pipeline.weeks.map((w) => ({ weekId: w.week.id, releases: w.crate.items.length, playlist: w.playlist.length })),
    review: r.pipeline.review.length,
  });
}

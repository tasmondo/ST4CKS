"use client";
/**
 * Demo admin actions (simulated): review decisions, source enable toggles,
 * "run ingestion now" and publishing. Decisions are kept in this browser
 * only. Ingestion runs the real pipeline over the fixture sources on the
 * server (demo-only route) and persists nothing.
 */
import { useState } from "react";
import { useSimulation, type SimRun } from "@/stores/simulation";
import { SimulatedBadge } from "./SimulatedBadge";
import type { DemoIngestionSummary } from "@/features/ingestion/demo-core";

const pill = (tone: "ok" | "warn" | "bad" | "muted") =>
  `tag rounded border px-1.5 py-0.5 ${{ ok: "text-status border-status/40", warn: "text-amber border-amber/40", bad: "text-[#e59a85] border-[#7a3b2a]", muted: "text-alloy border-[#3a3e41]" }[tone]}`;

export function SimSourceEnabled({ id, enabled }: { id: string; enabled: boolean }) {
  const override = useSimulation((s) => s.admin.sources[id]);
  const set = useSimulation((s) => s.setSourceEnabled);
  const value = override ?? enabled;
  return (
    <div className="flex flex-col items-start gap-1">
      {value ? "Yes" : <span className={pill("muted")}>Disabled</span>}
      <button type="button" className="text-xs text-alloy underline hover:text-sleeve" onClick={() => set(id, value === enabled ? !value : null)} data-testid={`sim-source-toggle-${id}`}>
        {value ? "Disable" : "Enable"}
      </button>
      {override !== undefined && override !== enabled && <span className="text-[11px] text-[#b9a3e3]">changed (simulated)</span>}
    </div>
  );
}

export function SimReviewStatus({ id, status }: { id: string; status: string }) {
  const decision = useSimulation((s) => s.admin.review[id]);
  const set = useSimulation((s) => s.setReview);
  if (decision)
    return (
      <div className="flex flex-wrap items-center gap-2" data-testid={`sim-review-${id}`} data-decision={decision}>
        <span className={pill(decision === "approved" ? "ok" : "muted")}>{decision}</span>
        <button type="button" className="text-xs text-alloy underline hover:text-sleeve" onClick={() => set(id, null)}>
          Undo
        </button>
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid={`sim-review-${id}`}>
      <span className={pill("warn")}>{status}</span>
      <button type="button" className="btn btn-sm" onClick={() => set(id, "approved")}>
        Approve
      </button>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => set(id, "dismissed")}>
        Dismiss
      </button>
    </div>
  );
}

export function SimReviewSummary({ total }: { total: number }) {
  const n = useSimulation((s) => Object.keys(s.admin.review).length);
  return (
    <p className="mb-3 flex flex-wrap items-center gap-2 text-ink-muted">
      <SimulatedBadge /> {total - n} open · {n} decided in this browser. Decisions are not written anywhere.
    </p>
  );
}

type IngestResponse = Pick<DemoIngestionSummary, "sources" | "items" | "crates" | "review">;

async function runOnServer(enabledOverrides: Record<string, boolean>): Promise<IngestResponse> {
  const res = await fetch("/api/demo/ingest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabledOverrides }) });
  if (!res.ok) throw new Error("demo ingestion failed");
  return (await res.json()) as IngestResponse;
}

/** `run` defaults to the demo-only server route; the standalone demo passes an in-browser runner. */
export function SimIngestPanel({ run: runner = runOnServer, where = "server" }: { run?: (enabledOverrides: Record<string, boolean>) => Promise<IngestResponse>; where?: "server" | "browser" }) {
  const overrides = useSimulation((s) => s.admin.sources);
  const runs = useSimulation((s) => s.admin.runs);
  const addRun = useSimulation((s) => s.addRun);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<IngestResponse | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const body = await runner(overrides);
      setLast(body);
      const r: SimRun = {
        id: `simrun-${Date.now()}`,
        at: new Date().toISOString(),
        sources: body.sources.length,
        ok: body.sources.reduce((n, s) => n + s.ok, 0),
        skipped: body.sources.reduce((n, s) => n + s.skipped, 0),
        failed: body.sources.reduce((n, s) => n + s.failed, 0),
        items: body.items,
        overrides: { ...overrides },
        crates: body.crates.map((c) => ({ weekId: c.weekId, releases: c.releases })),
      };
      addRun(r);
    } catch {
      setError("The demo ingestion run failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="bench mb-5 rounded-xl border border-[#3d3452] p-4" data-testid="sim-ingest">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold">Run ingestion now</h2>
        <SimulatedBadge />
        <button type="button" className="btn btn-sm btn-amber ml-auto" onClick={run} disabled={busy} data-testid="sim-ingest-run">
          {busy ? "Running…" : "Run ingestion"}
        </button>
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        Runs the real adapters and pipeline over the fictional fixture sources, with your source toggles ({Object.keys(overrides).length} changed). Nothing is fetched from the network and nothing is saved{where === "server" ? " on the server" : ""}.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-[#e59a85]">
          {error}
        </p>
      )}
      {last && (
        <div className="mt-3 text-sm" role="status" data-testid="sim-ingest-result">
          <p>
            {last.items} items from {last.sources.length} sources · {last.review} review items · crates:{" "}
            {last.crates.map((c) => `${c.weekId} ${c.releases} releases`).join(", ")}
          </p>
          <ul className="mt-2 grid gap-1 font-mono text-[11px] text-ink-muted sm:grid-cols-2">
            {last.sources.map((s) => (
              <li key={s.sourceId}>
                {s.sourceId}: {s.ok} ok · {s.skipped} skipped · {s.failed} failed · {s.items} items{s.lastError ? ` (${s.lastError})` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
      {runs.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-alloy">Simulated run history ({runs.length})</summary>
          <ul className="mt-1 space-y-0.5 font-mono text-ink-muted">
            {runs.map((r) => (
              <li key={r.id}>
                {r.at.slice(0, 19).replace("T", " ")}: {r.ok} ok, {r.skipped} skipped, {r.failed} failed, {r.items} items; {r.crates.map((c) => `${c.weekId}=${c.releases}`).join(" ")}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export function SimPublishPanel({ weekId, releaseCount }: { weekId: string; releaseCount: number }) {
  const all = useSimulation((s) => s.admin.publishes);
  const publishes = all.filter((p) => p.weekId === weekId);
  const publish = useSimulation((s) => s.publish);
  const current = publishes[0]?.version ?? 1;
  return (
    <section className="bench mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#3d3452] p-3" data-testid="sim-publish">
      <SimulatedBadge />
      <span className="text-sm">
        {weekId}: current version <strong data-testid="sim-publish-version">v{current}</strong> · {releaseCount} releases
      </span>
      <button type="button" className="btn btn-sm ml-auto" onClick={() => publish(weekId, releaseCount)} data-testid="sim-publish-run">
        Republish (simulated)
      </button>
      <p className="w-full text-xs text-ink-muted">Republishing atomically replaces the current version (one current crate per week). Here it only increments a counter in this browser; the public crate doesn&rsquo;t change.</p>
    </section>
  );
}

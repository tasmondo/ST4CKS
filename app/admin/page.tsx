import Link from "next/link";
import path from "node:path";
import { getAdminAccess } from "@/lib/auth/admin";
import { loadDemoCatalog } from "@/lib/database/demo-catalog";
import { runDemoIngestion } from "@/features/ingestion/demo-run";
import { IntegrationList } from "@/components/ui/IntegrationList";
import { EmptyState } from "@/components/ui/EmptyState";
import { matchRecording, MATCHING_MODEL_VERSION } from "@/features/matching/confidence";
import matchingCases from "@/fixtures/matching/cases.json";
import { SOURCE_LABEL } from "@/lib/format";
import { SCORING_VERSION, PUBLICATION_THRESHOLD } from "@/features/ranking/score";
import { getIntegrationStatus, getSimulation } from "@/lib/config/env";
import { SimIngestPanel, SimPublishPanel, SimReviewStatus, SimReviewSummary, SimSourceEnabled } from "@/components/simulation/SimAdmin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin" };

const TABS = [
  ["sources", "Sources"],
  ["runs", "Ingestion history"],
  ["review", "Review queue"],
  ["duplicates", "Duplicate review"],
  ["matching", "Match review"],
  ["publishing", "Publishing preview"],
  ["health", "System health"],
] as const;

function Th({ children }: { children: React.ReactNode }) {
  return <th className="border-b border-[#2a2d30] px-2 py-2 text-left font-mono text-[11px] font-normal uppercase tracking-wider text-alloy">{children}</th>;
}
function Td({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <td className={`border-b border-[#202224] px-2 py-1.5 align-top ${className}`}>{children}</td>;
}
function Pill({ tone, children }: { tone: "ok" | "warn" | "bad" | "muted"; children: React.ReactNode }) {
  const c = { ok: "text-status border-status/40", warn: "text-amber border-amber/40", bad: "text-[#e59a85] border-[#7a3b2a]", muted: "text-alloy border-[#3a3e41]" }[tone];
  return <span className={`tag rounded border px-1.5 py-0.5 ${c}`}>{children}</span>;
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; week?: string }> }) {
  const access = await getAdminAccess();
  if (access.kind === "denied")
    return (
      <EmptyState title="Admin access required" body={access.reason}>
        <Link className="btn" href="/auth">
          Sign in
        </Link>
      </EmptyState>
    );
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "sources";
  const c = loadDemoCatalog();
  const shopName = new Map(c.shops.map((s) => [s.id, s.name]));
  const relTitle = new Map(c.releases.map((r) => [r.id, r.title]));
  const sim = access.kind === "demo" && getSimulation().admin;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Discovery operations</h1>
        {access.kind === "demo" && (
          <p className="mt-2 rounded-md border border-[#4a3a2e] bg-[#1e1814] px-3 py-2 text-xs text-[#e6c9b4]" role="note">
            Demo admin: these screens show the demonstration pipeline&rsquo;s real outputs over fictional sources. {sim ? "Actions marked Simulated are stored only in this browser and change nothing on the server; real approvals and publishing require live mode with an admin account." : "Approvals and publishing actions require live mode with an admin account."}
          </p>
        )}
      </div>
      <nav aria-label="Admin sections" className="flex flex-wrap gap-1 border-b border-[#2a2d30]">
        {TABS.map(([k, l]) => (
          <Link key={k} href={`/admin?tab=${k}`} aria-current={tab === k ? "page" : undefined} className="rounded-t-md px-3 py-2 text-sm text-ink-muted hover:text-sleeve aria-[current=page]:bg-graphite aria-[current=page]:text-sleeve">
            {l}
          </Link>
        ))}
      </nav>
      <div className="overflow-x-auto text-sm" data-testid={`admin-${tab}`}>
        {tab === "sources" && (
          <table className="w-full min-w-[820px]">
            <thead>
              <tr>
                <Th>Shop</Th>
                <Th>Adapter</Th>
                <Th>Permission</Th>
                <Th>Enabled</Th>
                <Th>Status</Th>
                <Th>Last success</Th>
                <Th>Quality</Th>
              </tr>
            </thead>
            <tbody>
              {c.sources.map((s) => (
                <tr key={s.id}>
                  <Td>
                    {shopName.get(s.shopId)}
                    <div className="font-mono text-[11px] text-alloy">{s.id}</div>
                  </Td>
                  <Td>{SOURCE_LABEL[s.adapterType] ?? s.adapterType}</Td>
                  <Td>
                    <Pill tone={s.permissionStatus === "permitted" ? "ok" : s.permissionStatus === "permitted_with_conditions" ? "warn" : "bad"}>{s.permissionStatus}</Pill>
                    <div className="mt-1 max-w-[220px] text-xs text-alloy">{s.permissionBasis}</div>
                  </Td>
                  <Td>{sim ? <SimSourceEnabled id={s.id} enabled={s.enabled} /> : s.enabled ? "Yes" : <Pill tone="muted">Disabled</Pill>}</Td>
                  <Td>
                    <Pill tone={s.lastRunStatus === "ok" ? "ok" : s.lastRunStatus ? "bad" : "muted"}>{s.lastRunStatus ?? s.operationalStatus}</Pill>
                  </Td>
                  <Td className="font-mono text-xs">{s.lastSuccessfulIngestion?.slice(0, 16).replace("T", " ") ?? "—"}</Td>
                  <Td className="font-mono">{s.sourceQuality.toFixed(2)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === "runs" && sim && <SimIngestPanel />}
        {tab === "runs" && (
          <table className="w-full min-w-[720px]">
            <thead>
              <tr>
                <Th>Run</Th>
                <Th>Snapshot</Th>
                <Th>Status</Th>
                <Th>Items</Th>
                <Th>Error</Th>
              </tr>
            </thead>
            <tbody>
              {c.ingestionRuns.map((r) => (
                <tr key={r.id}>
                  <Td className="font-mono text-xs">{r.sourceId}</Td>
                  <Td className="font-mono text-xs">{r.snapshot}</Td>
                  <Td>
                    <Pill tone={r.status === "ok" ? "ok" : r.status === "skipped" ? "muted" : "bad"}>{r.status}</Pill>
                  </Td>
                  <Td className="font-mono">{r.itemCount}</Td>
                  <Td className="text-xs text-ink-muted">{r.error ? `${r.error}${r.retryable ? " (will retry)" : ""}` : "—"}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === "review" && sim && <SimReviewSummary total={c.review.length} />}
        {tab === "review" && (
          <table className="w-full min-w-[720px]">
            <thead>
              <tr>
                <Th>Kind</Th>
                <Th>Release</Th>
                <Th>Reason</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {c.review.map((r) => (
                <tr key={r.id}>
                  <Td>{r.kind}</Td>
                  <Td>{r.releaseId ? <Link className="underline" href={`/release/${r.releaseId}`}>{relTitle.get(r.releaseId)}</Link> : "—"}</Td>
                  <Td className="text-ink-muted">{r.reason}</Td>
                  <Td>{sim ? <SimReviewStatus id={r.id} status={r.status} /> : <Pill tone="warn">{r.status}</Pill>}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === "duplicates" && <Duplicates />}
        {tab === "matching" && (
          <>
            <p className="mb-3 text-ink-muted">
              Match model {MATCHING_MODEL_VERSION} evaluated live against {matchingCases.cases.length} labelled fixtures (simulated provider results — no Spotify calls).
            </p>
            <table className="w-full min-w-[820px]">
              <thead>
                <tr>
                  <Th>Case</Th>
                  <Th>Local recording</Th>
                  <Th>Decision</Th>
                  <Th>Confidence</Th>
                  <Th>Expected</Th>
                  <Th>Reasons</Th>
                </tr>
              </thead>
              <tbody>
                {matchingCases.cases.map((m) => {
                  const r = matchRecording(m.local, m.candidates.map((x) => ({ ...x, uri: `spotify:track:${x.id}` })));
                  const ok = r.decision === m.expected.decision && r.candidateId === m.expected.candidateId;
                  return (
                    <tr key={m.id}>
                      <Td className="font-mono text-xs">{m.id}</Td>
                      <Td>
                        {m.local.title}
                        {m.local.version ? ` (${m.local.version})` : ""} — {m.local.artists.join(", ")}
                        <div className="text-xs text-alloy">{m.description}</div>
                      </Td>
                      <Td>
                        <Pill tone={r.decision === "auto" ? "ok" : r.decision === "review" ? "warn" : "muted"}>{r.decision}</Pill>
                      </Td>
                      <Td className="font-mono">{r.confidence.toFixed(3)}</Td>
                      <Td>{ok ? <Pill tone="ok">match</Pill> : <Pill tone="bad">differs</Pill>}</Td>
                      <Td className="text-xs text-ink-muted">{r.reasons.join("; ")}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
        {tab === "publishing" && <Publishing weekParam={sp.week} simulated={!!sim} />}
        {tab === "health" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <section>
              <h2 className="text-lg font-semibold">Pipeline</h2>
              <dl className="mt-2 grid grid-cols-2 gap-2">
                {Object.entries(c.stats).map(([k, v]) => (
                  <div key={k} className="bench rounded-md p-2">
                    <dt className="tag text-alloy">{k.replace(/([A-Z])/g, " $1")}</dt>
                    <dd className="font-mono text-lg">{v}</dd>
                  </div>
                ))}
              </dl>
              <ul className="mt-3 space-y-1 font-mono text-xs text-ink-muted">
                {c.log.map((l, i) => (
                  <li key={i}>
                    [{l.level}] {l.message}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-alloy">
                Scoring {SCORING_VERSION}, threshold {PUBLICATION_THRESHOLD}. Matching {MATCHING_MODEL_VERSION}.
              </p>
            </section>
            <section>
              <h2 className="text-lg font-semibold">Integrations</h2>
              <IntegrationList items={getIntegrationStatus().integrations} />
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

async function Duplicates() {
  // Re-runs the real pipeline over the demo fixtures to surface catalogue-level duplicate decisions.
  const res = await runDemoIngestion(path.join(process.cwd(), "fixtures/demo"));
  const cat = res.pipeline.catalogue;
  const title = (id: string) => cat.releases.get(id)?.title ?? cat.recordings.get(id)?.title ?? id;
  return (
    <>
      <p className="mb-3 text-ink-muted">
        {res.pipeline.stats.duplicatePostsSkipped} duplicate source posts skipped; {res.pipeline.duplicates.length} catalogue cases flagged for review. Merges are automatic only for barcode, label + catalogue number, or exact artist + title + edition.
      </p>
      <table className="w-full min-w-[720px]">
        <thead>
          <tr>
            <Th>Kind</Th>
            <Th>Candidates</Th>
            <Th>Reason</Th>
          </tr>
        </thead>
        <tbody>
          {res.pipeline.duplicates.map((d, i) => (
            <tr key={i}>
              <Td>{d.kind}</Td>
              <Td>{d.candidateIds.map((id) => title(id)).join(" ↔ ")}</Td>
              <Td className="text-ink-muted">{d.reason}</Td>
            </tr>
          ))}
          {res.pipeline.duplicates.length === 0 && (
            <tr>
              <Td className="text-ink-muted">No open duplicate cases.</Td>
              <Td>{""}</Td>
              <Td>{""}</Td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

function Publishing({ weekParam, simulated }: { weekParam?: string; simulated: boolean }) {
  const c = loadDemoCatalog();
  const weekId = c.weeks.some((w) => w.id === weekParam) ? weekParam! : c.weeks[c.weeks.length - 1]!.id;
  const rel = new Map(c.releases.map((r) => [r.id, r]));
  const artist = new Map(c.artists.map((a) => [a.id, a.displayName]));
  const scores = c.scores.filter((s) => s.weekId === weekId).sort((a, b) => b.total - a.total);
  const playlist = c.playlistCandidates.filter((p) => p.weekId === weekId);
  const crate = c.crates.find((x) => x.weekId === weekId);
  return (
    <>
      {simulated && crate && <SimPublishPanel weekId={weekId} releaseCount={crate.items.length} />}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {c.weeks.map((w) => (
          <Link key={w.id} href={`/admin?tab=publishing&week=${w.id}`} aria-current={w.id === weekId ? "true" : undefined} className="btn btn-sm aria-[current=true]:border-amber">
            {w.id}
          </Link>
        ))}
        <span className="text-ink-muted">
          {scores.filter((s) => s.eligible).length} eligible · {scores.filter((s) => !s.eligible).length} excluded · {playlist.length} playlist candidates
        </span>
      </div>
      <table className="w-full min-w-[900px]">
        <thead>
          <tr>
            <Th>Release</Th>
            <Th>Total</Th>
            <Th>Rec</Th>
            <Th>Cons</Th>
            <Th>Edit</Th>
            <Th>Genre</Th>
            <Th>Meta</Th>
            <Th>Decision</Th>
          </tr>
        </thead>
        <tbody>
          {scores.map((s) => {
            const r = rel.get(s.releaseId);
            return (
              <tr key={s.releaseId} className={s.eligible ? "" : "opacity-60"}>
                <Td>
                  {r?.title}
                  <div className="text-xs text-alloy">{r?.artistIds.map((a) => artist.get(a)).join(" & ")}</div>
                </Td>
                <Td className="font-mono font-semibold">{s.total}</Td>
                <Td className="font-mono">{s.components.recency}</Td>
                <Td className="font-mono">{s.components.consensus}</Td>
                <Td className="font-mono">{s.components.editorial}</Td>
                <Td className="font-mono">{s.components.genre}</Td>
                <Td className="font-mono">{s.components.metadata}</Td>
                <Td>{s.eligible ? <Pill tone="ok">Publish</Pill> : <span className="text-xs text-ink-muted">{s.ineligibilityReasons.join("; ")}</span>}</Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

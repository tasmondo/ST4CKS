"use client";
/**
 * Simulated playlist export for a crate (demo mode). Runs the production
 * `exportPlaylist` orchestration and `matchRecording` model against the
 * simulated catalogue, so auto / review / no-match decisions, the
 * include-review option and idempotent re-export behave as they would live.
 */
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import type { CrateView } from "@/types/view";
import { exportPlaylist, type ExportReport } from "@/features/playlists/export";
import { createSimulatedExportPort, type SimRecording } from "@/providers/simulated/music-service";
import { useSimulation } from "@/stores/simulation";
import { SimulatedBadge } from "./SimulatedBadge";

export interface SimCandidate {
  recordingId: string;
  releaseId: string;
}

export function playlistName(weekLabel: string) {
  return `CR4TES — Weekly Digs — ${weekLabel}`;
}

export function SimExportDialog({ crate, candidates }: { crate: CrateView; candidates: SimCandidate[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const connected = useSimulation((s) => s.music.connected);
  const [includeReview, setIncludeReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ExportReport | null>(null);

  const recordings = useMemo(() => {
    const out: Array<SimRecording & { label: string }> = [];
    for (const c of candidates) {
      const rel = crate.releases.find((r) => r.id === c.releaseId);
      const t = rel?.tracks.find((x) => x.recordingId === c.recordingId);
      if (!rel || !t) continue;
      out.push({ recordingId: t.recordingId, title: t.title, version: t.version, artists: t.artists, durationMs: t.durationMs, isrc: t.isrc, releaseTitle: rel.title, label: `${t.title}${t.version ? ` (${t.version})` : ""} — ${t.artists.join(", ")}` });
    }
    return out;
  }, [candidates, crate.releases]);
  const label = (id: string) => recordings.find((r) => r.recordingId === id)?.label ?? id;

  async function run() {
    setBusy(true);
    try {
      const st = useSimulation.getState();
      const prior = st.exports[crate.week.id];
      const stillThere = prior && st.playlists.some((p) => p.id === prior.playlistId);
      const port = createSimulatedExportPort(recordings, {
        createPlaylist: (name, description) => useSimulation.getState().createPlaylist({ name, description, weekId: crate.week.id }),
        setTracks: (id, tracks) => useSimulation.getState().setPlaylistTracks(id, tracks),
        snapshotOf: (id) => useSimulation.getState().playlists.find((p) => p.id === id)?.snapshotId ?? null,
      });
      const r = await exportPlaylist({
        name: playlistName(crate.week.label),
        description: `New vinyl releases recommended by independent record shops, ${crate.week.label}. Created by CR4TES (simulated).`,
        candidates: recordings.map((x) => ({ recordingId: x.recordingId, local: x })),
        port,
        includeReview,
        prior: stillThere ? prior : null,
      });
      if (r.status === "created" && r.playlistId) useSimulation.getState().recordExport(crate.week.id, { playlistId: r.playlistId, playlistUrl: r.playlistUrl ?? "", snapshotId: r.snapshotId });
      setReport(r);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          setReport(null);
          ref.current?.showModal();
        }}
        data-testid="sim-export-open"
      >
        Export playlist <SimulatedBadge className="ml-1" />
      </button>
      <dialog ref={ref} aria-labelledby="sim-export-h" className="m-auto max-h-[85dvh] w-[min(94vw,620px)] overflow-y-auto rounded-xl border border-[#3d3452] bg-[#16171a] p-5 text-sleeve backdrop:bg-black/60" data-testid="sim-export">
        <div className="flex items-center gap-2">
          <h2 id="sim-export-h" className="text-lg font-semibold">
            Export this crate as a playlist
          </h2>
          <SimulatedBadge />
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          &ldquo;{playlistName(crate.week.label)}&rdquo;: {recordings.length} candidate tracks, matched with the production confidence model against a simulated catalogue.
        </p>
        {!connected ? (
          <div className="mt-4 flex flex-col gap-2">
            <p className="text-sm">Connect the simulated music service first.</p>
            <Link className="btn btn-sm self-start" href="/settings#sim-ms-h">
              Go to Settings
            </Link>
          </div>
        ) : (
          <>
            <label className="mt-4 flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 accent-[#cd764b]" checked={includeReview} onChange={(e) => setIncludeReview(e.target.checked)} data-testid="sim-include-review" />
              Also include matches that need review (confidence 0.70–0.90)
            </label>
            <div className="mt-3 flex gap-2">
              <button type="button" className="btn btn-sm btn-amber" onClick={run} disabled={busy || recordings.length === 0} data-testid="sim-export-run">
                {busy ? "Exporting…" : "Create playlist"}
              </button>
            </div>
          </>
        )}
        {report && (
          <div className="mt-4 flex flex-col gap-3 text-sm" role="status" data-testid="sim-export-report" data-status={report.status}>
            <p className="font-semibold">
              {report.status === "created" && `Playlist created with ${report.added} tracks.`}
              {report.status === "already_exported" && "This week was already exported. No second playlist was created."}
              {report.status === "manually_modified" && "The playlist was changed in the service after export, so CR4TES won't overwrite it."}
              {report.status === "not_created" && "No playlist was created."}
            </p>
            {report.status !== "not_created" && report.playlistId && (
              <Link className="underline" href={`/settings#playlist-${report.playlistId}`}>
                View it in the simulated library
              </Link>
            )}
            {report.errors.length > 0 && report.status !== "manually_modified" && <p className="text-[#e59a85]">{report.errors.join(" ")}</p>}
            {(report.status === "created" || report.status === "not_created") && (
              <>
                <p className="text-ink-muted">
                  {report.matched.length} confident · {report.needsReview.length} need review{includeReview ? " (included)" : " (left out)"} · {report.unmatched.length} not found
                </p>
                {report.needsReview.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-amber">Needs review</summary>
                    <ul className="mt-1 space-y-1 text-xs text-ink-muted">
                      {report.needsReview.map((r) => (
                        <li key={r.recordingId}>
                          {label(r.recordingId)}: {r.confidence.toFixed(2)}, {r.reasons.join("; ")}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {report.unmatched.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-alloy">Not found (stay in the crate)</summary>
                    <ul className="mt-1 space-y-1 text-xs text-ink-muted">
                      {report.unmatched.map((r) => (
                        <li key={r.recordingId}>
                          {label(r.recordingId)}: {r.reasons.join("; ")}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            )}
          </div>
        )}
        <form method="dialog" className="mt-5 flex justify-end">
          <button className="btn btn-sm btn-ghost" data-testid="sim-export-close">
            Close
          </button>
        </form>
      </dialog>
    </>
  );
}

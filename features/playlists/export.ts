/**
 * Spotify playlist export orchestration. Takes playlist candidates (ordered),
 * resolves each to a confident provider match (cached matches first, then
 * search + confidence model), and creates the playlist only from AUTO
 * matches unless the user explicitly includes reviewed matches. Produces a
 * full report of skipped items — nothing is silently dropped.
 */
import { buildSearchQuery, matchRecording, type LocalRecording, type MatchResult } from "@/features/matching/confidence";

export interface ExportCandidate {
  recordingId: string;
  local: LocalRecording;
  cachedMatch?: MatchResult | null;
}

export interface ExportPort {
  search(q: string): Promise<Parameters<typeof matchRecording>[1]>;
  createPlaylist(name: string, description: string): Promise<{ id: string; url: string }>;
  addItems(playlistId: string, uris: string[]): Promise<number | { added: number; snapshotId?: string }>;
  /** Current snapshot id of a playlist (to detect manual edits). */
  getSnapshot?(playlistId: string): Promise<string | null>;
}

/** Record of a previous export for the same user + week (idempotency). */
export interface PriorExport {
  playlistId: string;
  playlistUrl: string;
  snapshotId: string | null;
}

export interface ExportReport {
  playlistId: string | null;
  playlistUrl: string | null;
  added: number;
  matched: Array<{ recordingId: string; uri: string; confidence: number }>;
  needsReview: Array<{ recordingId: string; uri: string | null; confidence: number; reasons: string[] }>;
  unmatched: Array<{ recordingId: string; reasons: string[] }>;
  errors: string[];
  status: "created" | "already_exported" | "manually_modified" | "not_created";
  snapshotId: string | null;
}

export async function exportPlaylist(p: { name: string; description: string; candidates: ExportCandidate[]; port: ExportPort; includeReview?: boolean; minTracks?: number; prior?: PriorExport | null }): Promise<ExportReport> {
  const report: ExportReport = { playlistId: null, playlistUrl: null, added: 0, matched: [], needsReview: [], unmatched: [], errors: [], status: "not_created", snapshotId: null };
  // Idempotency: one playlist per user per week. A repeated job never creates a second playlist,
  // and never rewrites a playlist the user has edited in Spotify since we created it.
  if (p.prior) {
    report.playlistId = p.prior.playlistId;
    report.playlistUrl = p.prior.playlistUrl;
    report.snapshotId = p.prior.snapshotId;
    const current = p.port.getSnapshot ? await p.port.getSnapshot(p.prior.playlistId) : null;
    report.status = current && p.prior.snapshotId && current !== p.prior.snapshotId ? "manually_modified" : "already_exported";
    if (report.status === "manually_modified") report.errors.push("The playlist was changed in Spotify after export; CR4TES will not overwrite it.");
    return report;
  }
  const uris: string[] = [];
  const seen = new Set<string>();
  for (const c of p.candidates) {
    let m = c.cachedMatch ?? null;
    if (!m) {
      try {
        m = matchRecording(c.local, await p.port.search(buildSearchQuery(c.local)));
      } catch (e) {
        report.errors.push(`${c.recordingId}: ${e instanceof Error ? e.message : "search failed"}`);
        report.unmatched.push({ recordingId: c.recordingId, reasons: ["search failed"] });
        continue;
      }
    }
    if (m.decision === "auto" && m.uri) {
      report.matched.push({ recordingId: c.recordingId, uri: m.uri, confidence: m.confidence });
      if (!seen.has(m.uri)) uris.push(m.uri), seen.add(m.uri);
    } else if (m.decision === "review") {
      report.needsReview.push({ recordingId: c.recordingId, uri: m.uri, confidence: m.confidence, reasons: m.reasons });
      if (p.includeReview && m.uri && !seen.has(m.uri)) uris.push(m.uri), seen.add(m.uri);
    } else report.unmatched.push({ recordingId: c.recordingId, reasons: m.reasons });
  }
  if (uris.length < (p.minTracks ?? 1)) {
    report.errors.push(`Only ${uris.length} confident matches — playlist not created.`);
    return report;
  }
  const pl = await p.port.createPlaylist(p.name, p.description);
  report.playlistId = pl.id;
  report.playlistUrl = pl.url;
  const added = await p.port.addItems(pl.id, uris);
  report.added = typeof added === "number" ? added : added.added;
  report.snapshotId = typeof added === "number" ? null : added.snapshotId ?? null;
  report.status = "created";
  return report;
}

/**
 * Pure collection logic (no storage). Track-level and release-level saves.
 *
 * Model:
 *  - A track save is keyed by `${releaseId}:${recordingId}` so the same
 *    recording on two releases is two distinct saves (provenance preserved),
 *    while saving the same release track twice is idempotent.
 *  - A release save records the intent "I own/want this whole record" and
 *    saves every track on it.
 *  - Removing one track from a fully saved release downgrades it to a
 *    partial save (release entry removed, other tracks kept).
 *  - Status is derived: none | partial (k of n) | complete.
 */
import type { ReleaseView, TrackView } from "@/types/view";

export interface ReleaseSnapshot {
  releaseId: string;
  title: string;
  artists: string[];
  label: string | null;
  catalogueNumber: string | null;
  releaseDate: string | null;
  artwork: string | null;
  genres: string[];
  trackCount: number;
  weekId: string | null;
  origin: "demo" | "live";
}

export interface TrackSave {
  key: string;
  releaseId: string;
  recordingId: string;
  releaseTrackId: string;
  position: string;
  title: string;
  version: string | null;
  artists: string[];
  durationMs: number | null;
  savedAt: string;
  release: ReleaseSnapshot;
}

export interface ReleaseSave {
  releaseId: string;
  savedAt: string;
  release: ReleaseSnapshot;
}

export interface CollectionData {
  tracks: Record<string, TrackSave>;
  releases: Record<string, ReleaseSave>;
}

export const emptyCollection = (): CollectionData => ({ tracks: {}, releases: {} });

export const trackKey = (releaseId: string, recordingId: string) => `${releaseId}:${recordingId}`;

export function snapshotOf(r: ReleaseView): ReleaseSnapshot {
  return {
    releaseId: r.id,
    title: r.title,
    artists: r.artists,
    label: r.label?.name ?? null,
    catalogueNumber: r.catalogueNumber,
    releaseDate: r.releaseDate,
    artwork: r.artwork.front,
    genres: r.genres.map((g) => g.name),
    trackCount: r.tracks.length,
    weekId: r.crate?.weekId ?? null,
    origin: r.origin,
  };
}

function trackSave(r: ReleaseView, t: TrackView, now: string): TrackSave {
  return {
    key: trackKey(r.id, t.recordingId),
    releaseId: r.id,
    recordingId: t.recordingId,
    releaseTrackId: t.id,
    position: t.position,
    title: t.title,
    version: t.version,
    artists: t.artists,
    durationMs: t.durationMs,
    savedAt: now,
    release: snapshotOf(r),
  };
}

export type Mutation =
  | { kind: "save_track"; release: ReleaseView; track: TrackView }
  | { kind: "remove_track"; releaseId: string; recordingId: string }
  | { kind: "save_release"; release: ReleaseView }
  | { kind: "remove_release"; releaseId: string };

/** Apply a mutation immutably. Idempotent: re-applying gives the same result. */
export function applyMutation(c: CollectionData, m: Mutation, now = new Date().toISOString()): CollectionData {
  const tracks = { ...c.tracks };
  const releases = { ...c.releases };
  switch (m.kind) {
    case "save_track": {
      const k = trackKey(m.release.id, m.track.recordingId);
      if (!tracks[k]) tracks[k] = trackSave(m.release, m.track, now);
      // Saving the last missing track completes the release implicitly? No —
      // completion is derived; a release *entry* is only created by save_release.
      break;
    }
    case "remove_track": {
      delete tracks[trackKey(m.releaseId, m.recordingId)];
      delete releases[m.releaseId]; // downgrade to partial
      break;
    }
    case "save_release": {
      for (const t of m.release.tracks) {
        const k = trackKey(m.release.id, t.recordingId);
        if (!tracks[k]) tracks[k] = trackSave(m.release, t, now);
      }
      if (!releases[m.release.id]) releases[m.release.id] = { releaseId: m.release.id, savedAt: now, release: snapshotOf(m.release) };
      break;
    }
    case "remove_release": {
      delete releases[m.releaseId];
      for (const [k, t] of Object.entries(tracks)) if (t.releaseId === m.releaseId) delete tracks[k];
      break;
    }
  }
  return { tracks, releases };
}

export type ReleaseStatus = { state: "none" | "partial" | "complete"; saved: number; total: number; label: string };

export function releaseStatus(c: CollectionData, releaseId: string, totalTracks: number): ReleaseStatus {
  const saved = Object.values(c.tracks).filter((t) => t.releaseId === releaseId).length;
  const whole = !!c.releases[releaseId];
  if (whole || (totalTracks > 0 && saved >= totalTracks)) return { state: "complete", saved: totalTracks, total: totalTracks, label: whole ? "Release saved" : `All ${totalTracks} tracks saved` };
  if (saved === 0) return { state: "none", saved: 0, total: totalTracks, label: "Not saved" };
  return { state: "partial", saved, total: totalTracks, label: `${saved} of ${totalTracks} tracks saved` };
}

export const isTrackSaved = (c: CollectionData, releaseId: string, recordingId: string) => !!c.tracks[trackKey(releaseId, recordingId)];

/* ---------------- Views: grouping, search, filter, sort ---------------- */

export interface CollectionRow {
  release: ReleaseSnapshot;
  tracks: TrackSave[];
  status: ReleaseStatus;
  lastSavedAt: string;
}

export type SortKey = "recent" | "artist" | "title" | "label" | "release_date";

export interface CollectionQuery {
  text?: string;
  genre?: string | null;
  label?: string | null;
  status?: "all" | "complete" | "partial";
  sort?: SortKey;
}

export function groupByRelease(c: CollectionData): CollectionRow[] {
  const map = new Map<string, CollectionRow>();
  for (const t of Object.values(c.tracks)) {
    const row = map.get(t.releaseId) ?? { release: t.release, tracks: [], status: releaseStatus(c, t.releaseId, t.release.trackCount), lastSavedAt: t.savedAt };
    row.tracks.push(t);
    if (t.savedAt > row.lastSavedAt) row.lastSavedAt = t.savedAt;
    map.set(t.releaseId, row);
  }
  for (const r of Object.values(c.releases)) {
    const row = map.get(r.releaseId);
    if (row && r.savedAt > row.lastSavedAt) row.lastSavedAt = r.savedAt;
  }
  for (const row of map.values()) row.tracks.sort((a, b) => a.position.localeCompare(b.position, "en", { numeric: true }));
  return [...map.values()];
}

const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function queryCollection(c: CollectionData, q: CollectionQuery = {}): CollectionRow[] {
  let rows = groupByRelease(c);
  if (q.text?.trim()) {
    const terms = norm(q.text).split(/\s+/).filter(Boolean);
    rows = rows.filter((r) => {
      const hay = norm([r.release.title, ...r.release.artists, r.release.label ?? "", r.release.catalogueNumber ?? "", ...r.tracks.map((t) => `${t.title} ${t.artists.join(" ")}`)].join(" "));
      return terms.every((t) => hay.includes(t));
    });
  }
  if (q.genre) rows = rows.filter((r) => r.release.genres.includes(q.genre!));
  if (q.label) rows = rows.filter((r) => r.release.label === q.label);
  if (q.status && q.status !== "all") rows = rows.filter((r) => r.status.state === q.status);
  const by = q.sort ?? "recent";
  const cmp: Record<SortKey, (a: CollectionRow, b: CollectionRow) => number> = {
    recent: (a, b) => b.lastSavedAt.localeCompare(a.lastSavedAt),
    artist: (a, b) => (a.release.artists[0] ?? "").localeCompare(b.release.artists[0] ?? "") || a.release.title.localeCompare(b.release.title),
    title: (a, b) => a.release.title.localeCompare(b.release.title),
    label: (a, b) => (a.release.label ?? "~").localeCompare(b.release.label ?? "~"),
    release_date: (a, b) => (b.release.releaseDate ?? "").localeCompare(a.release.releaseDate ?? ""),
  };
  return rows.sort((a, b) => cmp[by](a, b) || a.release.releaseId.localeCompare(b.release.releaseId));
}

/* ---------------- Export ---------------- */

function csvCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function exportCsv(c: CollectionData): string {
  const header = ["release_id", "release_title", "release_artists", "label", "catalogue_number", "release_date", "position", "track_title", "version", "track_artists", "duration_ms", "release_saved", "saved_at"];
  const lines = [header.join(",")];
  const rows = queryCollection(c, { sort: "artist" });
  for (const r of rows)
    for (const t of r.tracks)
      lines.push(
        [r.release.releaseId, r.release.title, r.release.artists.join(" & "), r.release.label, r.release.catalogueNumber, r.release.releaseDate, t.position, t.title, t.version, t.artists.join(" & "), t.durationMs, c.releases[r.release.releaseId] ? "yes" : "no", t.savedAt]
          .map(csvCell)
          .join(","),
      );
  return lines.join("\n") + "\n";
}

export function exportJson(c: CollectionData, meta: { exportedAt?: string; origin?: string } = {}): string {
  return JSON.stringify(
    {
      format: "cr4tes-collection",
      version: 1,
      exportedAt: meta.exportedAt ?? new Date().toISOString(),
      origin: meta.origin ?? "device",
      releases: queryCollection(c, { sort: "artist" }).map((r) => ({
        ...r.release,
        releaseSaved: !!c.releases[r.release.releaseId],
        status: r.status.label,
        tracks: r.tracks.map(({ release: _r, ...t }) => t),
      })),
    },
    null,
    2,
  );
}

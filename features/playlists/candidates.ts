/**
 * Weekly playlist candidate generation (spec §38) from independently ranked
 * releases. Provider availability never influences selection; unmatched
 * tracks simply stay in the CR4TES crate.
 */
import type { PlaylistCandidate, Recording, ReleaseTrack } from "@/types/domain";
import { normaliseName, normaliseVersion } from "@/features/metadata/normalise";

export interface PlaylistOptions {
  minLength?: number;
  maxLength?: number;
  maxPerRelease?: number;
  maxPerArtist?: number;
}

export function playlistName(weekRange: string): string {
  return `CR4TES — Weekly Digs — ${weekRange}`;
}

export function generatePlaylistCandidates(
  weekId: string,
  rankedReleaseIds: string[],
  tracksByRelease: Map<string, ReleaseTrack[]>,
  recordings: Map<string, Recording>,
  opts: PlaylistOptions = {},
): PlaylistCandidate[] {
  const maxLength = opts.maxLength ?? 60;
  const maxPerRelease = opts.maxPerRelease ?? 2;
  const maxPerArtist = opts.maxPerArtist ?? 3;
  const out: PlaylistCandidate[] = [];
  const perArtist = new Map<string, number>();
  const seen = new Set<string>();

  // Round-robin: best track(s) of each release in rank order, then second picks.
  for (let pass = 0; pass < maxPerRelease && out.length < maxLength; pass++) {
    for (const releaseId of rankedReleaseIds) {
      if (out.length >= maxLength) break;
      const tracks = tracksByRelease.get(releaseId) ?? [];
      const t = tracks[pass];
      if (!t) continue;
      const rec = recordings.get(t.recordingId);
      if (!rec) continue;
      const credited = rec.artistIds.length ? rec.artistIds : ["unknown"];
      if (credited.some((a) => (perArtist.get(a) ?? 0) >= maxPerArtist)) continue;
      const equivalence = rec.isrc ?? `${rec.artistIds.join("+")}|${normaliseName(rec.title)}|${normaliseVersion(rec.version)}`;
      if (seen.has(equivalence)) continue;
      seen.add(equivalence);
      for (const a of credited) perArtist.set(a, (perArtist.get(a) ?? 0) + 1);
      out.push({
        weekId,
        recordingId: rec.id,
        releaseId,
        rank: out.length + 1,
        selectionReason: pass === 0 ? `Lead track from crate rank ${rankedReleaseIds.indexOf(releaseId) + 1}` : `Second pick from crate rank ${rankedReleaseIds.indexOf(releaseId) + 1}`,
      });
    }
  }
  return out;
}

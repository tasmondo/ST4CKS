/**
 * Simulated music-service catalogue and export port (demo mode only).
 *
 * Stands in for the Spotify Web API when it is not configured, so the full
 * matching → export → idempotent re-export flow can be exercised in the
 * browser. Search results are generated deterministically from each
 * recording's id with realistic imperfections:
 *   - most recordings have an exact listing (plus a different-version decoy);
 *   - some only have a listing whose duration disagrees, or that isn't
 *     playable in the market (→ review);
 *   - some only have a different version (→ no match: never auto-matched);
 *   - some aren't listed at all (→ no match).
 * The real confidence model (`matchRecording`) and export orchestration
 * (`exportPlaylist`) run unchanged against it. URIs use a `simulated:` scheme
 * and nothing is sent anywhere.
 */
import { buildSearchQuery, type LocalRecording, type ProviderCandidate } from "@/features/matching/confidence";
import type { ExportPort } from "@/features/playlists/export";

export interface SimRecording extends LocalRecording {
  recordingId: string;
}

export type SimListing = "exact" | "duration_off" | "other_version" | "missing";

function hash(s: string): number {
  // FNV-1a 32-bit
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Which kind of listing the simulated catalogue holds for a recording (deterministic). */
export function listingFor(recordingId: string): SimListing {
  const b = hash(recordingId) % 100;
  return b < 74 ? "exact" : b < 86 ? "duration_off" : b < 93 ? "other_version" : "missing";
}

const providerName = (title: string, version?: string | null) => (version ? `${title} - ${version}` : title);

function decoyVersion(version?: string | null): string {
  return version && /dub/i.test(version) ? "Extended Remix" : "Dub";
}

export function simulatedCandidates(r: SimRecording): ProviderCandidate[] {
  const h = hash(r.recordingId).toString(36);
  const base = { artists: r.artists, albumName: r.releaseTitle ?? null, isPlayable: true };
  const exact: ProviderCandidate = { ...base, id: `${h}a`, uri: `simulated:track:${h}a`, name: providerName(r.title, r.version), durationMs: r.durationMs ?? null, isrc: r.isrc ?? null };
  const decoy: ProviderCandidate = { ...base, id: `${h}d`, uri: `simulated:track:${h}d`, name: providerName(r.title, decoyVersion(r.version)), durationMs: r.durationMs ? r.durationMs + 95_000 : null, isrc: null };
  switch (listingFor(r.recordingId)) {
    case "exact":
      return [exact, decoy];
    case "duration_off":
      // Duration disagrees by 12 s; when the local duration is unknown, the listing is unavailable in the market instead. Both cap at review.
      return [r.durationMs ? { ...exact, isrc: null, durationMs: r.durationMs + 12_000 } : { ...exact, isrc: null, isPlayable: false }];
    case "other_version":
      return [decoy];
    case "missing":
      return [];
  }
}

/** The library side of the simulated service (implemented by the simulation store in the browser). */
export interface SimLibrary {
  createPlaylist(name: string, description: string): { id: string };
  setTracks(playlistId: string, tracks: Array<{ uri: string; name: string; artists: string[] }>): string;
  snapshotOf(playlistId: string): string | null;
}

export function createSimulatedExportPort(recordings: SimRecording[], library: SimLibrary): ExportPort {
  const byQuery = new Map<string, ProviderCandidate[]>();
  const byUri = new Map<string, ProviderCandidate>();
  for (const r of recordings) {
    const cands = simulatedCandidates(r);
    const q = buildSearchQuery(r);
    byQuery.set(q, [...(byQuery.get(q) ?? []), ...cands]);
    for (const c of cands) byUri.set(c.uri, c);
  }
  return {
    async search(q) {
      return byQuery.get(q) ?? [];
    },
    async createPlaylist(name, description) {
      const pl = library.createPlaylist(name, description);
      return { id: pl.id, url: `/settings#playlist-${pl.id}` };
    },
    async addItems(playlistId, uris) {
      const tracks = uris.map((uri) => {
        const c = byUri.get(uri);
        return { uri, name: c?.name ?? uri, artists: c?.artists ?? [] };
      });
      const snapshotId = library.setTracks(playlistId, tracks);
      return { added: tracks.length, snapshotId };
    },
    async getSnapshot(playlistId) {
      return library.snapshotOf(playlistId);
    },
  };
}

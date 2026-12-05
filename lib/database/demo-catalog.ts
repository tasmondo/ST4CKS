/**
 * Loads the generated demonstration catalogue (server-only).
 */
import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import type {
  Artist,
  DiscoveryEvidence,
  DiscoverySource,
  Genre,
  MediaAsset,
  PlaylistCandidate,
  RecordLabel,
  RecordShop,
  Recording,
  Release,
  ReleaseScore,
  ReleaseTrack,
  WeeklyCrate,
} from "@/types/domain";
import type { IngestionRunRecord } from "@/features/ingestion/runner";
import type { ReviewItem, SourcePostRecord } from "@/features/discovery/pipeline";

export interface DemoCatalog {
  origin: "demo";
  scoringVersion: string;
  shops: RecordShop[];
  sources: Array<DiscoverySource & { lastRunStatus: string | null }>;
  weeks: Array<{ id: string; startUtc: string; endUtc: string; timezone: string; label: string; localStartDate: string; localEndDate: string; publicationStatus: string }>;
  crates: WeeklyCrate[];
  scores: ReleaseScore[];
  classifications: Array<{ releaseId: string; classification: string; reason: string; weekId: string; label: string }>;
  playlistCandidates: PlaylistCandidate[];
  artists: Artist[];
  labels: RecordLabel[];
  releases: Release[];
  recordings: Recording[];
  tracks: ReleaseTrack[];
  genres: Genre[];
  evidence: DiscoveryEvidence[];
  posts: SourcePostRecord[];
  review: ReviewItem[];
  ingestionRuns: IngestionRunRecord[];
  assets: MediaAsset[];
  stats: Record<string, number>;
  log: Array<{ level: string; message: string }>;
}

let cache: DemoCatalog | null = null;

export function loadDemoCatalog(): DemoCatalog {
  if (!cache) {
    const file = path.join(process.cwd(), "fixtures", "generated", "demo-catalog.json");
    cache = JSON.parse(readFileSync(file, "utf8")) as DemoCatalog;
  }
  return cache;
}

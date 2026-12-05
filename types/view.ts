/** View models served to the UI (shared by demo and live repositories). */
export interface ShopRef {
  id: string;
  name: string;
  town: string;
  region: string;
}

export interface RecommendationView {
  shop: ShopRef;
  type: "stock_listing" | "featured_new_release" | "staff_recommendation";
  observedAt: string;
  url: string | null;
  sourceKind: string;
  fictional: boolean;
  excerpt?: string;
}

export interface TrackView {
  id: string; // release_track id
  recordingId: string;
  position: string;
  side: string | null;
  title: string;
  version: string | null;
  artists: string[];
  durationMs: number | null;
  isrc: string | null;
  /** Genuine audio exists for this recording. */
  playable: boolean;
  audioUrl: string | null;
  bpm: number | null;
}

export interface LabelView {
  name: string;
  style: { paper: string; ink: string; motif: string } | null;
}

export interface ReleaseView {
  id: string;
  title: string;
  artists: string[];
  label: LabelView | null;
  catalogueNumber: string | null;
  barcode: string | null;
  releaseDate: string | null;
  releaseDatePrecision: string;
  releaseType: string;
  format: string;
  edition: string | null;
  genres: Array<{ id: string; name: string }>;
  artwork: { front: string | null; back: string | null; dominant: string | null };
  tracks: TrackView[];
  recommendations: RecommendationView[];
  origin: "demo" | "live";
  crate?: { weekId: string; rank: number; score: number; components: Record<string, number> } | null;
}

export interface WeekView {
  id: string;
  label: string;
  startUtc: string;
  endUtc: string;
  timezone: string;
  localStartDate: string;
  localEndDate: string;
}

export interface CrateView {
  id: string;
  week: WeekView;
  publishedAt: string;
  scoringVersion: string;
  stats: { releaseCount: number; trackCount: number; shopCount: number; playableTrackCount: number };
  releases: ReleaseView[];
  shops: ShopRef[];
  playlistCandidateCount: number;
  origin: "demo" | "live";
}

export interface ArchiveEntry {
  week: WeekView;
  stats: CrateView["stats"];
  covers: Array<string | null>;
  isCurrent: boolean;
}

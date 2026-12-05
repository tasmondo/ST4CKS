/**
 * Shared CR4TES domain schemas.
 *
 * These Zod schemas are the single source of truth for data moving between
 * ingestion adapters, the processing pipeline, persistence (Postgres or local
 * fixtures) and the UI. Artist, recording, release edition, release-track
 * position, shop recommendation, provider match and collection entry are kept
 * as separate entities (spec §17).
 */
import { z } from "zod";

export const Id = z.string().min(1);
export const IsoDateTime = z.string().datetime({ offset: true });
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const UK_REGIONS = [
  "London",
  "South East",
  "South West",
  "East of England",
  "West Midlands",
  "East Midlands",
  "Yorkshire and the Humber",
  "North West",
  "North East",
  "Scotland",
  "Wales",
  "Northern Ireland",
] as const;

export const DataOrigin = z.enum(["demo", "live"]);
export type DataOrigin = z.infer<typeof DataOrigin>;

/* ------------------------------------------------------------------ */
/* Record shops and sources                                            */
/* ------------------------------------------------------------------ */

export const AdapterType = z.enum([
  "rss",
  "atom",
  "product_feed",
  "website_jsonld",
  "website_rules",
  "instagram_graph",
  "newsletter",
  "manual",
  "csv",
]);
export type AdapterType = z.infer<typeof AdapterType>;

export const PermissionStatus = z.enum([
  "unreviewed",
  "permitted",
  "permitted_with_conditions",
  "denied",
  "expired",
]);

export const RecordShop = z.object({
  id: Id,
  name: z.string(),
  town: z.string(),
  region: z.enum(UK_REGIONS),
  website: z.string().url().nullable(),
  socialHandles: z.record(z.string(), z.string()).default({}),
  genreSpecialisms: z.array(z.string()),
  /** "independent" | "group:<owner>" — group members never count as separate consensus. */
  independenceStatus: z.string(),
  activeStatus: z.enum(["active", "paused", "retired"]),
  origin: DataOrigin,
  blurb: z.string().optional(),
});
export type RecordShop = z.infer<typeof RecordShop>;

export const DiscoverySource = z.object({
  id: Id,
  shopId: Id,
  adapterType: AdapterType,
  endpoint: z.string(),
  configuration: z.record(z.string(), z.unknown()).default({}),
  permissionStatus: PermissionStatus,
  permissionBasis: z.string().nullable(),
  refreshIntervalMinutes: z.number().int().positive(),
  enabled: z.boolean(),
  operationalStatus: z.enum(["healthy", "degraded", "failing", "disabled", "unknown"]),
  lastSuccessfulIngestion: IsoDateTime.nullable(),
  sourceQuality: z.number().min(0).max(1),
  origin: DataOrigin,
});
export type DiscoverySource = z.infer<typeof DiscoverySource>;

/** A raw retrieved item after adapter-level normalisation (before extraction). */
export const NormalisedSourceItem = z.object({
  sourceId: Id,
  shopId: Id,
  externalIdentifier: z.string().nullable(),
  canonicalUrl: z.string().nullable(),
  publishedAt: IsoDateTime,
  retrievedAt: IsoDateTime,
  title: z.string().default(""),
  text: z.string().default(""),
  /** Structured product data (JSON-LD MusicAlbum/Product or feed fields), if any. */
  structured: z.record(z.string(), z.unknown()).nullable().default(null),
  imageUrls: z.array(z.string()).default([]),
  contentHash: z.string(),
});
export type NormalisedSourceItem = z.infer<typeof NormalisedSourceItem>;

/* ------------------------------------------------------------------ */
/* Independent catalogue                                               */
/* ------------------------------------------------------------------ */

export const ReleaseType = z.enum(["single", "ep", "album", "compilation", "remix", "unknown"]);
export const ReleaseFormat = z.enum(["12in", "10in", "7in", "2x12in", "lp", "digital", "cassette", "unknown"]);
export const DatePrecision = z.enum(["day", "month", "year", "unknown"]);

export const Artist = z.object({
  id: Id,
  displayName: z.string(),
  normalisedName: z.string(),
});
export type Artist = z.infer<typeof Artist>;

export const RecordLabel = z.object({
  id: Id,
  name: z.string(),
  normalisedName: z.string(),
  website: z.string().nullable(),
  /** Visual identity for the original generic centre label. */
  labelStyle: z
    .object({ paper: z.string(), ink: z.string(), motif: z.string() })
    .optional(),
});
export type RecordLabel = z.infer<typeof RecordLabel>;

export const Recording = z.object({
  id: Id,
  title: z.string(),
  normalisedTitle: z.string(),
  version: z.string().nullable(),
  isrc: z.string().nullable(),
  durationMs: z.number().int().positive().nullable(),
  artistIds: z.array(Id),
  /** Demonstration audio asset path, only when a genuine audio file exists. */
  audioAsset: z.string().nullable(),
  bpm: z.number().nullable().optional(),
});
export type Recording = z.infer<typeof Recording>;

export const ReleaseTrack = z.object({
  id: Id,
  releaseId: Id,
  recordingId: Id,
  disc: z.number().int().positive().default(1),
  side: z.string().nullable(),
  position: z.string(),
  titleOverride: z.string().nullable().default(null),
});
export type ReleaseTrack = z.infer<typeof ReleaseTrack>;

export const Release = z.object({
  id: Id,
  title: z.string(),
  labelId: Id.nullable(),
  catalogueNumber: z.string().nullable(),
  barcode: z.string().nullable(),
  releaseDate: IsoDate.nullable(),
  releaseDatePrecision: DatePrecision,
  releaseType: ReleaseType,
  edition: z.string().nullable(),
  format: ReleaseFormat,
  artistIds: z.array(Id),
  genreIds: z.array(Id),
  artwork: z
    .object({
      front: z.string().nullable(),
      back: z.string().nullable(),
      /** Palette extracted from the original artwork for UI tinting. */
      dominant: z.string().optional(),
      assetId: z.string().nullable(),
    })
    .default({ front: null, back: null, assetId: null }),
  origin: DataOrigin,
});
export type Release = z.infer<typeof Release>;

export const Genre = z.object({
  id: Id,
  name: z.string(),
  parentId: Id.nullable(),
  aliases: z.array(z.string()),
});
export type Genre = z.infer<typeof Genre>;

/* ------------------------------------------------------------------ */
/* Discovery evidence, classification, scoring                         */
/* ------------------------------------------------------------------ */

export const RecommendationType = z.enum(["stock_listing", "featured_new_release", "staff_recommendation"]);
export type RecommendationType = z.infer<typeof RecommendationType>;

export const Classification = z.enum([
  "new_release",
  "new_ep_or_album",
  "new_single_or_remix",
  "forthcoming",
  "reissue_or_repress",
  "restock",
  "older_recommendation",
  "unrelated",
  "uncertain",
]);
export type Classification = z.infer<typeof Classification>;

export const DiscoveryEvidence = z.object({
  id: Id,
  releaseId: Id,
  sourcePostId: Id,
  sourceId: Id,
  shopId: Id,
  recommendationType: RecommendationType,
  observedAt: IsoDateTime,
  extractionConfidence: z.number().min(0).max(1),
  canonicalUrl: z.string().nullable(),
  excerpt: z.string().optional(),
});
export type DiscoveryEvidence = z.infer<typeof DiscoveryEvidence>;

export const ScoreComponents = z.object({
  recency: z.number(),
  consensus: z.number(),
  editorial: z.number(),
  genre: z.number(),
  metadata: z.number(),
});
export type ScoreComponents = z.infer<typeof ScoreComponents>;

export const ReleaseScore = z.object({
  releaseId: Id,
  weekId: Id,
  components: ScoreComponents,
  total: z.number(),
  eligible: z.boolean(),
  ineligibilityReasons: z.array(z.string()),
  scoringVersion: z.string(),
});
export type ReleaseScore = z.infer<typeof ReleaseScore>;

/* ------------------------------------------------------------------ */
/* Weeks, crates, playlists                                            */
/* ------------------------------------------------------------------ */

export const DiscoveryWeek = z.object({
  id: Id,
  startUtc: IsoDateTime,
  endUtc: IsoDateTime,
  timezone: z.string(),
  label: z.string(),
  publicationStatus: z.enum(["open", "finalising", "published"]),
});
export type DiscoveryWeek = z.infer<typeof DiscoveryWeek>;

export const CrateItem = z.object({
  releaseId: Id,
  score: z.number(),
  displayRank: z.number().int().positive(),
  components: ScoreComponents,
  shopIds: z.array(Id),
});
export type CrateItem = z.infer<typeof CrateItem>;

export const WeeklyCrate = z.object({
  id: Id,
  weekId: Id,
  title: z.string(),
  version: z.number().int().positive(),
  publishedAt: IsoDateTime,
  items: z.array(CrateItem),
  stats: z.object({
    releaseCount: z.number().int(),
    trackCount: z.number().int(),
    shopCount: z.number().int(),
    playableTrackCount: z.number().int(),
  }),
  scoringVersion: z.string(),
  origin: DataOrigin,
});
export type WeeklyCrate = z.infer<typeof WeeklyCrate>;

export const PlaylistCandidate = z.object({
  weekId: Id,
  recordingId: Id,
  releaseId: Id,
  rank: z.number().int().positive(),
  selectionReason: z.string(),
});
export type PlaylistCandidate = z.infer<typeof PlaylistCandidate>;

/* ------------------------------------------------------------------ */
/* Collections                                                         */
/* ------------------------------------------------------------------ */

export const CollectionReleaseEntry = z.object({
  releaseId: Id,
  addedAt: IsoDateTime,
  /** "full" = release-level save; tracks may also be saved independently. */
  releaseLevel: z.boolean(),
  discoveredInWeekId: Id.nullable(),
});
export type CollectionReleaseEntry = z.infer<typeof CollectionReleaseEntry>;

export const CollectionTrackEntry = z.object({
  releaseId: Id,
  releaseTrackId: Id,
  recordingId: Id,
  addedAt: IsoDateTime,
  discoveredInWeekId: Id.nullable(),
});
export type CollectionTrackEntry = z.infer<typeof CollectionTrackEntry>;

/* ------------------------------------------------------------------ */
/* Media assets and provenance                                         */
/* ------------------------------------------------------------------ */

export const MediaAsset = z.object({
  id: Id,
  kind: z.enum(["sleeve_front", "sleeve_back", "centre_label", "audio", "texture", "icon"]),
  path: z.string(),
  provenance: z.string(),
  rights: z.string(),
  permittedUses: z.array(z.string()),
  generator: z.string().nullable(),
});
export type MediaAsset = z.infer<typeof MediaAsset>;

/* ------------------------------------------------------------------ */
/* Playback contract (spec §76)                                        */
/* ------------------------------------------------------------------ */

export const PlaybackProviderId = z.enum(["demo-audio", "spotify-external", "spotify-sdk", "none"]);
export type PlaybackProviderId = z.infer<typeof PlaybackProviderId>;

export interface PlaybackCapabilities {
  play: boolean;
  pause: boolean;
  seek: boolean;
  volume: boolean;
  nextPrevious: boolean;
  /** Whether turntable rotation/tonearm may be driven by this provider's clock. */
  mechanicalSync: boolean;
  /** Whether pitch may alter audio (only independently licensed/demo audio). */
  varispeed: boolean;
}

export interface PlaybackState {
  activeTrackId: string | null;
  activeReleaseId: string | null;
  durationMs: number | null;
  positionMs: number;
  isPlaying: boolean;
  isBuffering: boolean;
  isReady: boolean;
  playbackCapabilities: PlaybackCapabilities;
  lastUpdatedAt: number;
  provider: PlaybackProviderId;
  error: string | null;
}

/**
 * CR4TES Release Discovery Score (spec §32). Transparent, deterministic, max 100.
 * It ranks independent discovery signals; it does not measure musical quality.
 * No Spotify/chart/popularity input is accepted by this module's API.
 */
import type { Classification, RecommendationType, ScoreComponents } from "@/types/domain";
import { daysBetween } from "@/features/discovery/week";
import { ELIGIBLE_CLASSIFICATIONS } from "@/features/metadata/classify";
import { GENRE_BY_ID } from "@/features/metadata/genres";

export const SCORING_VERSION = "cr4tes-rds-1.0.0";
export const PUBLICATION_THRESHOLD = 55;

export interface ScoringInput {
  releaseId: string;
  releaseDate: string | null;
  releaseDatePrecision: "day" | "month" | "year" | "unknown";
  /** Local date of the end of the discovery week (Sunday) used as recency reference. */
  referenceDate: string;
  classification: Classification;
  /** Qualifying evidence observed within the week window. */
  evidence: Array<{ shopId: string; recommendationType: RecommendationType; observedAt: string }>;
  /** shopId -> independence status ("independent" or "group:<owner>") */
  shopIndependence: Map<string, string>;
  genreIds: string[];
  genreVia: "exact" | "alias" | "none";
  metadata: {
    artist: FieldVerification;
    title: FieldVerification;
    releaseDate: FieldVerification;
    label: FieldVerification;
    tracks: FieldVerification;
  };
  previouslyPublished: boolean;
  unresolvedConflict: boolean;
  evidencePermitted: boolean;
}

/** "verified" = structured data or corroborated by ≥2 shops; "single" = one prose source. */
export type FieldVerification = "verified" | "single" | "missing";

export interface ScoringResult {
  components: ScoreComponents;
  total: number;
  eligible: boolean;
  reasons: string[];
  independentShopCount: number;
}

export function recencyPoints(ageDays: number): number | null {
  if (ageDays < 0) return null;
  if (ageDays <= 7) return 30;
  if (ageDays <= 14) return 22;
  if (ageDays <= 28) return 12;
  return null;
}

/** Count independent consensus units: repeat posts from a shop count once; group-owned shops count once per group. */
export function independentShopUnits(shopIds: Iterable<string>, independence: Map<string, string>): number {
  const units = new Set<string>();
  for (const id of shopIds) {
    const status = independence.get(id) ?? "independent";
    units.add(status.startsWith("group:") ? status : `shop:${id}`);
  }
  return units.size;
}

export function consensusPoints(units: number): number {
  if (units <= 0) return 0;
  if (units === 1) return 8;
  if (units === 2) return 16;
  if (units === 3) return 22;
  return 25;
}

const EDITORIAL: Record<RecommendationType, number> = {
  stock_listing: 5,
  featured_new_release: 12,
  staff_recommendation: 20,
};

/**
 * Genre relevance (15): documented rule
 *  - 15: at least one recognised sub-genre matched by its canonical name
 *  - 12: recognised sub-genre via alias, or top-level genre by name
 *  -  8: top-level genre via alias only
 *  -  0: no taxonomy match (fails "appropriate genre relevance")
 */
export function genrePoints(genreIds: string[], via: "exact" | "alias" | "none"): number {
  if (!genreIds.length || via === "none") return 0;
  const hasSub = genreIds.some((g) => GENRE_BY_ID.get(g)?.parentId);
  if (hasSub && via === "exact") return 15;
  if (hasSub || via === "exact") return 12;
  return 8;
}

/** Metadata verification (10): 2 per verified field, 1 per single-source field, across 5 fields. */
export function metadataPoints(m: ScoringInput["metadata"]): number {
  const v = (f: FieldVerification) => (f === "verified" ? 2 : f === "single" ? 1 : 0);
  return v(m.artist) + v(m.title) + v(m.releaseDate) + v(m.label) + v(m.tracks);
}

export function scoreRelease(input: ScoringInput): ScoringResult {
  const reasons: string[] = [];
  const age =
    input.releaseDate && input.releaseDatePrecision === "day" ? daysBetween(input.releaseDate, input.referenceDate) : null;
  const rec = age === null ? null : recencyPoints(age);
  if (rec === null) reasons.push(age === null ? "Release date not verified to the day" : `Release is ${age} days old (outside 0–28)`);

  const shopIds = new Set(input.evidence.map((e) => e.shopId));
  const units = independentShopUnits(shopIds, input.shopIndependence);
  if (units < 1) reasons.push("No qualifying independent record shop signal in this window");

  const editorial = input.evidence.reduce((m, e) => Math.max(m, EDITORIAL[e.recommendationType]), 0);
  const genre = genrePoints(input.genreIds, input.genreVia);
  if (genre === 0) reasons.push("No electronic-music genre relevance established");
  if (!ELIGIBLE_CLASSIFICATIONS.has(input.classification)) reasons.push(`Classified as ${input.classification}`);
  if (input.unresolvedConflict) reasons.push("Unresolved release-status conflict");
  if (input.previouslyPublished) reasons.push("Already published in an earlier crate");
  if (!input.evidencePermitted) reasons.push("Discovery evidence not permitted for publication");

  const components: ScoreComponents = {
    recency: rec ?? 0,
    consensus: consensusPoints(units),
    editorial,
    genre,
    metadata: metadataPoints(input.metadata),
  };
  const total = components.recency + components.consensus + components.editorial + components.genre + components.metadata;
  if (reasons.length === 0 && total < PUBLICATION_THRESHOLD) reasons.push(`Score ${total} below threshold ${PUBLICATION_THRESHOLD}`);
  return { components, total, eligible: reasons.length === 0, reasons, independentShopCount: units };
}

export interface RankableItem {
  releaseId: string;
  total: number;
  components: ScoreComponents;
  releaseDate: string | null;
  firstObservedAt: string;
}

/**
 * Deterministic ordering: total ↓, consensus ↓, editorial ↓, release date ↓
 * (newer first), first observed ↑ (earlier signal first), releaseId ↑.
 */
export function compareRanked(a: RankableItem, b: RankableItem): number {
  return (
    b.total - a.total ||
    b.components.consensus - a.components.consensus ||
    b.components.editorial - a.components.editorial ||
    (b.releaseDate ?? "").localeCompare(a.releaseDate ?? "") ||
    a.firstObservedAt.localeCompare(b.firstObservedAt) ||
    a.releaseId.localeCompare(b.releaseId)
  );
}

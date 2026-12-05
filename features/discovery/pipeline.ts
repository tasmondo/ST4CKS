/**
 * The discovery pipeline: normalised source items → deduplicated posts →
 * extraction → classification → catalogue (release/recording dedup) →
 * evidence → weekly scoring → crate + playlist candidate publication.
 *
 * Pure and deterministic: identical inputs always yield identical outputs
 * (DISC-08). Used by the demo fixtures, the live job runner and the tests.
 */
import type {
  Classification,
  DiscoveryEvidence,
  DiscoverySource,
  NormalisedSourceItem,
  PlaylistCandidate,
  RecordShop,
  ReleaseScore,
  WeeklyCrate,
} from "@/types/domain";
import { extractRelease, type ExtractedRelease } from "@/features/metadata/extract";
import { classifyRelease, ELIGIBLE_CLASSIFICATIONS } from "@/features/metadata/classify";
import { CatalogueBuilder, type DuplicateCase } from "@/features/metadata/catalogue";
import { stableId } from "@/features/metadata/normalise";
import { compareRanked, scoreRelease, SCORING_VERSION, PUBLICATION_THRESHOLD, type FieldVerification } from "@/features/ranking/score";
import { generatePlaylistCandidates } from "@/features/playlists/candidates";
import { isWithinWeek, localDate, type WeekWindow } from "./week";

export interface PipelineOptions {
  origin: "demo" | "live";
  lookbackDays?: number;
  maxCrateSize?: number;
  threshold?: number;
  /** Release ids already published before the first week processed here. */
  previouslyPublished?: Iterable<string>;
  /** Fixed publication timestamp function (deterministic for tests/demo). */
  publishedAtFor?: (w: WeekWindow) => string;
}

export interface SourcePostRecord {
  id: string;
  sourceId: string;
  shopId: string;
  externalIdentifier: string | null;
  canonicalUrl: string | null;
  publishedAt: string;
  retrievedAt: string;
  contentHash: string;
  title: string;
}

export interface ReviewItem {
  id: string;
  kind: "extraction" | "classification" | "duplicate";
  sourcePostId: string | null;
  releaseId: string | null;
  reason: string;
  status: "open";
}

export interface EvidenceClassification {
  evidenceId: string;
  classification: Classification;
  confidence: number;
  reason: string;
}

export interface WeekResult {
  week: WeekWindow;
  scores: ReleaseScore[];
  crate: WeeklyCrate;
  playlist: PlaylistCandidate[];
  classifications: Array<{ releaseId: string; classification: Classification; confidence: number; reason: string }>;
}

export interface PipelineResult {
  catalogue: CatalogueBuilder;
  posts: SourcePostRecord[];
  evidence: DiscoveryEvidence[];
  evidenceClassifications: EvidenceClassification[];
  extractions: Map<string, ExtractedRelease>;
  review: ReviewItem[];
  duplicates: DuplicateCase[];
  weeks: WeekResult[];
  log: Array<{ level: "info" | "warn"; message: string }>;
  stats: {
    itemsIn: number;
    duplicatePostsSkipped: number;
    blockedBySourcePolicy: number;
    unrelated: number;
    extracted: number;
  };
}

export function sourcePostKey(item: NormalisedSourceItem): string {
  if (item.externalIdentifier) return `ext:${item.sourceId}:${item.externalIdentifier}`;
  if (item.canonicalUrl) return `url:${item.canonicalUrl.replace(/[?#].*$/, "").replace(/\/$/, "")}`;
  return `hash:${item.contentHash}`;
}

export function runPipeline(
  shops: RecordShop[],
  sources: DiscoverySource[],
  items: NormalisedSourceItem[],
  weeks: WeekWindow[],
  opts: PipelineOptions,
): PipelineResult {
  const lookback = opts.lookbackDays ?? 28;
  const maxCrate = opts.maxCrateSize ?? 40;
  const threshold = opts.threshold ?? PUBLICATION_THRESHOLD;
  const sourceById = new Map(sources.map((s) => [s.id, s]));
  const shopIndependence = new Map(shops.map((s) => [s.id, s.independenceStatus]));
  const catalogue = new CatalogueBuilder(opts.origin);
  const log: PipelineResult["log"] = [];
  const review: ReviewItem[] = [];
  const posts: SourcePostRecord[] = [];
  const evidence: DiscoveryEvidence[] = [];
  const evidenceClassifications: EvidenceClassification[] = [];
  const extractions = new Map<string, ExtractedRelease>();
  const stats = { itemsIn: items.length, duplicatePostsSkipped: 0, blockedBySourcePolicy: 0, unrelated: 0, extracted: 0 };

  // 1. Deterministic order + source-content dedup.
  const sorted = [...items].sort(
    (a, b) => a.publishedAt.localeCompare(b.publishedAt) || a.sourceId.localeCompare(b.sourceId) || sourcePostKey(a).localeCompare(sourcePostKey(b)),
  );
  const seen = new Set<string>();
  const seenHashes = new Set<string>();
  for (const item of sorted) {
    const key = sourcePostKey(item);
    if (seen.has(key) || seenHashes.has(`${item.sourceId}:${item.contentHash}`)) {
      stats.duplicatePostsSkipped++;
      continue;
    }
    seen.add(key);
    seenHashes.add(`${item.sourceId}:${item.contentHash}`);

    const source = sourceById.get(item.sourceId);
    if (!source || !source.enabled || source.permissionStatus === "denied" || source.permissionStatus === "expired") {
      stats.blockedBySourcePolicy++;
      continue;
    }
    const post: SourcePostRecord = {
      id: stableId("post", key),
      sourceId: item.sourceId,
      shopId: item.shopId,
      externalIdentifier: item.externalIdentifier,
      canonicalUrl: item.canonicalUrl,
      publishedAt: item.publishedAt,
      retrievedAt: item.retrievedAt,
      contentHash: item.contentHash,
      title: item.title,
    };
    posts.push(post);

    // 2. Extraction.
    const ex = extractRelease(item);
    if (!ex.ok || !ex.release) {
      if (ex.relevant) {
        review.push({ id: stableId("rev", post.id, "extraction"), kind: "extraction", sourcePostId: post.id, releaseId: null, reason: ex.reason ?? "Extraction failed", status: "open" });
      } else {
        stats.unrelated++;
      }
      continue;
    }
    stats.extracted++;
    const observedDate = localDate(new Date(item.publishedAt));
    const decision = classifyRelease(ex.release, { observedDate, lookbackDays: lookback });

    // 3. Catalogue + evidence.
    const { releaseId } = catalogue.upsert(ex.release, item.shopId);
    const ev: DiscoveryEvidence = {
      id: stableId("ev", post.id, item.shopId, releaseId),
      releaseId,
      sourcePostId: post.id,
      sourceId: item.sourceId,
      shopId: item.shopId,
      recommendationType: ex.release.recommendationType,
      observedAt: item.publishedAt,
      extractionConfidence: ex.release.confidence,
      canonicalUrl: item.canonicalUrl,
      excerpt: item.text.slice(0, 180),
    };
    // Uniqueness: (source post, shop, release)
    if (!evidence.some((e) => e.id === ev.id)) evidence.push(ev);
    extractions.set(ev.id, ex.release);
    evidenceClassifications.push({ evidenceId: ev.id, ...decision });
    if (decision.classification === "uncertain") {
      review.push({ id: stableId("rev", ev.id, "classification"), kind: "classification", sourcePostId: post.id, releaseId, reason: decision.reason, status: "open" });
    }
  }
  for (const d of catalogue.duplicates) {
    review.push({ id: stableId("rev", d.kind, d.reason, ...d.candidateIds), kind: "duplicate", sourcePostId: null, releaseId: d.kind === "release" ? d.candidateIds[0] ?? null : null, reason: d.reason, status: "open" });
  }

  // 4. Weekly scoring and publication.
  const published = new Set<string>(opts.previouslyPublished ?? []);
  const weekResults: WeekResult[] = [];
  for (const week of weeks) {
    const inWeek = evidence.filter((e) => isWithinWeek(new Date(e.observedAt), week));
    const byRelease = new Map<string, DiscoveryEvidence[]>();
    for (const e of inWeek) byRelease.set(e.releaseId, [...(byRelease.get(e.releaseId) ?? []), e]);

    const scores: ReleaseScore[] = [];
    const classifications: WeekResult["classifications"] = [];
    const rankable: Array<Parameters<typeof compareRanked>[0] & { shopIds: string[] }> = [];

    for (const [releaseId, evs] of [...byRelease.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const release = catalogue.releases.get(releaseId)!;
      const permittedEvs = evs.filter((e) => {
        const st = sourceById.get(e.sourceId)?.permissionStatus;
        return st === "permitted" || st === "permitted_with_conditions";
      });
      const exs = evs.map((e) => extractions.get(e.id)!).filter(Boolean);
      const first = [...evs].sort((a, b) => a.observedAt.localeCompare(b.observedAt))[0]!;
      const observedDate = localDate(new Date(first.observedAt));
      const merged: ExtractedRelease = {
        ...exs[0]!,
        releaseDate: release.releaseDate,
        releaseDatePrecision: release.releaseDatePrecision,
        releaseType: release.releaseType,
        signals: {
          reissue: exs.some((x) => x.signals.reissue),
          restock: exs.every((x) => x.signals.restock),
          forthcoming: exs.some((x) => x.signals.forthcoming),
          newRelease: exs.some((x) => x.signals.newRelease),
        },
      };
      const decision = classifyRelease(merged, { observedDate, lookbackDays: lookback });
      classifications.push({ releaseId, classification: decision.classification, confidence: decision.confidence, reason: decision.reason });

      const prov = catalogue.provenance.get(releaseId);
      const fv = (field: string): FieldVerification => {
        const p = prov?.get(field);
        if (!p) return "missing";
        if (p.structured || p.shops.size >= 2) return p.conflicts.length && !p.structured ? "single" : "verified";
        return "single";
      };
      const dateConflict = (prov?.get("releaseDate")?.conflicts.length ?? 0) > 0;
      const genreVia = exs.some((x) => x.genreVia === "exact") ? "exact" : exs.some((x) => x.genreVia === "alias") ? "alias" : "none";

      const result = scoreRelease({
        releaseId,
        releaseDate: release.releaseDate,
        releaseDatePrecision: release.releaseDatePrecision,
        referenceDate: observedDate,
        classification: decision.classification,
        evidence: permittedEvs.map((e) => ({ shopId: e.shopId, recommendationType: e.recommendationType, observedAt: e.observedAt })),
        shopIndependence,
        genreIds: release.genreIds,
        genreVia,
        metadata: { artist: fv("artist"), title: fv("title"), releaseDate: fv("releaseDate"), label: fv("label"), tracks: fv("tracks") },
        previouslyPublished: published.has(releaseId),
        unresolvedConflict: dateConflict || decision.classification === "uncertain",
        evidencePermitted: permittedEvs.length > 0,
      });
      const finalEligible = result.eligible && result.total >= threshold;
      scores.push({
        releaseId,
        weekId: week.id,
        components: result.components,
        total: result.total,
        eligible: finalEligible,
        ineligibilityReasons: result.reasons,
        scoringVersion: SCORING_VERSION,
      });
      if (finalEligible) {
        rankable.push({
          releaseId,
          total: result.total,
          components: result.components,
          releaseDate: release.releaseDate,
          firstObservedAt: first.observedAt,
          shopIds: [...new Set(permittedEvs.map((e) => e.shopId))].sort(),
        });
      }
    }

    rankable.sort(compareRanked);
    const chosen = rankable.slice(0, maxCrate);
    for (const c of chosen) published.add(c.releaseId);
    const tracksByRelease = new Map(chosen.map((c) => [c.releaseId, catalogue.tracksFor(c.releaseId)]));
    const trackCount = [...tracksByRelease.values()].reduce((n, t) => n + t.length, 0);
    const playable = [...tracksByRelease.values()].flat().filter((t) => catalogue.recordings.get(t.recordingId)?.audioAsset).length;
    const crate: WeeklyCrate = {
      id: stableId("crate", week.id, 1),
      weekId: week.id,
      title: `Weekly Digs ${week.id}`,
      version: 1,
      publishedAt: opts.publishedAtFor ? opts.publishedAtFor(week) : week.endUtc.toISOString(),
      items: chosen.map((c, i) => ({ releaseId: c.releaseId, score: c.total, displayRank: i + 1, components: c.components, shopIds: c.shopIds })),
      stats: {
        releaseCount: chosen.length,
        trackCount,
        shopCount: new Set(chosen.flatMap((c) => c.shopIds)).size,
        playableTrackCount: playable,
      },
      scoringVersion: SCORING_VERSION,
      origin: opts.origin,
    };
    const playlist = generatePlaylistCandidates(week.id, chosen.map((c) => c.releaseId), tracksByRelease, catalogue.recordings);
    weekResults.push({ week, scores, crate, playlist, classifications });
    log.push({ level: "info", message: `${week.id}: ${byRelease.size} candidate releases, ${chosen.length} selected for the crate` });
    if (chosen.length === 0) log.push({ level: "warn", message: `${week.id}: no qualifying releases — its crate is empty (shown as empty if published, never padded)` });
  }

  // Keep eligible classes referenced for tree-shaking clarity.
  void ELIGIBLE_CLASSIFICATIONS;
  return { catalogue, posts, evidence, evidenceClassifications, extractions, review, duplicates: catalogue.duplicates, weeks: weekResults, log, stats };
}

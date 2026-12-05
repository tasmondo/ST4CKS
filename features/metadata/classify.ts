/**
 * Release classification (spec §27). Deterministic rules; every decision
 * carries a human-readable reason so it can be audited or corrected.
 */
import type { Classification } from "@/types/domain";
import type { ExtractedRelease } from "./extract";
import { daysBetween } from "@/features/discovery/week";

export const ELIGIBLE_CLASSIFICATIONS: ReadonlySet<Classification> = new Set([
  "new_release",
  "new_ep_or_album",
  "new_single_or_remix",
]);

export interface ClassificationDecision {
  classification: Classification;
  confidence: number;
  reason: string;
}

export interface ClassifyOptions {
  /** Local calendar date the recommendation was observed (YYYY-MM-DD). */
  observedDate: string;
  lookbackDays?: number;
}

export function classifyRelease(r: ExtractedRelease, opts: ClassifyOptions): ClassificationDecision {
  const lookback = opts.lookbackDays ?? 28;
  const s = r.signals;

  if (s.reissue && s.newRelease) {
    return {
      classification: "uncertain",
      confidence: 0.4,
      reason: "Conflicting signals: described as both new and reissued/repressed",
    };
  }
  if (s.reissue) {
    return { classification: "reissue_or_repress", confidence: 0.9, reason: "Reissue/repress wording in source" };
  }

  if (!r.releaseDate || r.releaseDatePrecision === "unknown") {
    if (s.restock) return { classification: "restock", confidence: 0.75, reason: "Restock with no verifiable release date" };
    return {
      classification: "uncertain",
      confidence: 0.3,
      reason: "Release date could not be established — cannot verify recency",
    };
  }
  if (r.releaseDatePrecision === "year") {
    const age = daysBetween(r.releaseDate, opts.observedDate);
    if (age > 365) return { classification: s.restock ? "restock" : "older_recommendation", confidence: 0.8, reason: "Release year is well outside the eligibility window" };
    return { classification: "uncertain", confidence: 0.35, reason: "Only the release year is known" };
  }

  const age = daysBetween(r.releaseDate, opts.observedDate);

  if (age < 0 || (s.forthcoming && age < 0)) {
    return { classification: "forthcoming", confidence: 0.85, reason: `Release date ${r.releaseDate} is after the observation date` };
  }
  if (r.releaseDatePrecision === "month" && age <= lookback + 31) {
    return { classification: "uncertain", confidence: 0.4, reason: "Only the release month is known; recency is ambiguous" };
  }
  if (age > lookback) {
    if (s.restock) return { classification: "restock", confidence: 0.85, reason: `Restock of a ${age}-day-old release` };
    return { classification: "older_recommendation", confidence: 0.85, reason: `Released ${age} days before observation (limit ${lookback})` };
  }
  // Within window. A restock of a verified recent release is still a new release.
  const base = s.restock ? "Restocked, but independently dated within the window" : `Released ${age} days before observation`;
  if (r.releaseType === "ep" || r.releaseType === "album" || r.releaseType === "compilation") {
    return { classification: "new_ep_or_album", confidence: 0.9, reason: base };
  }
  if (r.releaseType === "single" || r.releaseType === "remix") {
    return { classification: "new_single_or_remix", confidence: 0.9, reason: base };
  }
  return { classification: "new_release", confidence: 0.85, reason: base };
}

export const CLASSIFICATION_LABEL: Record<Classification, string> = {
  new_release: "Genuine new release",
  new_ep_or_album: "New EP or album",
  new_single_or_remix: "New single or remix",
  forthcoming: "Forthcoming",
  reissue_or_repress: "Reissue or repress",
  restock: "Restock",
  older_recommendation: "Older recommendation",
  unrelated: "Unrelated content",
  uncertain: "Uncertain — needs review",
};

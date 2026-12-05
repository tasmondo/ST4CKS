/**
 * Provider match confidence model (Spotify catalogue matching).
 *
 * A CR4TES recording is matched to provider candidates returned by a search.
 * Signals:
 *   - ISRC equality (strongest; still sanity-checked against title/duration)
 *   - title similarity (normalised, version stripped)
 *   - version agreement (Original ≡ empty; remix/dub/edit must agree)
 *   - artist overlap (normalised, featured artists considered)
 *   - duration proximity
 *   - album/release title agreement (weak signal)
 *
 * Decisions: auto (≥ 0.90), review (0.70–0.90), none (< 0.70).
 * Hard caps stop a confident-looking wrong version (e.g. a remix matched to
 * the original) from ever being auto-matched.
 */
import { normaliseName, normaliseVersion, splitVersion } from "@/features/metadata/normalise";

export const MATCHING_MODEL_VERSION = "cr4tes-match-1.0.0";
export const AUTO_THRESHOLD = 0.9;
export const REVIEW_THRESHOLD = 0.7;

export interface LocalRecording {
  title: string;
  version?: string | null;
  artists: string[];
  durationMs?: number | null;
  isrc?: string | null;
  releaseTitle?: string | null;
}

export interface ProviderCandidate {
  id: string;
  uri: string;
  name: string;
  artists: string[];
  durationMs: number | null;
  isrc?: string | null;
  albumName?: string | null;
  isPlayable?: boolean | null;
}

export type MatchDecision = "auto" | "review" | "none";

export interface MatchResult {
  candidateId: string | null;
  uri: string | null;
  confidence: number;
  decision: MatchDecision;
  method: "isrc" | "metadata" | "none";
  signals: Record<string, number>;
  reasons: string[];
  modelVersion: string;
}

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  const t = ` ${s} `;
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

/** Sørensen–Dice coefficient over character bigrams. */
export function similarity(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a);
  const B = bigrams(b);
  let inter = 0;
  let total = 0;
  for (const [g, n] of A) {
    inter += Math.min(n, B.get(g) ?? 0);
    total += n;
  }
  for (const n of B.values()) total += n;
  return (2 * inter) / total;
}

const FEAT = /\s*[([]?\s*(?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[)\]]?/i;

/** Split a provider title like "Track (Dub Mix) [feat. X]" into base/version/featured. */
export function parseProviderTitle(name: string): { base: string; version: string; featured: string[] } {
  let featured: string[] = [];
  let s = name;
  const f = s.match(FEAT);
  if (f) {
    featured = f[1]!.split(/,|&| and /i).map((x) => normaliseName(x)).filter(Boolean);
    s = s.replace(FEAT, " ");
  }
  // "Title - Dub Mix" (Spotify style) → "Title (Dub Mix)"
  const dash = s.match(/^(.*?)\s+-\s+(.+)$/);
  if (dash && /(mix|remix|dub|edit|version|instrumental|rework|vip|remaster|beats|live)/i.test(dash[2]!)) s = `${dash[1]} (${dash[2]})`;
  const rem = s.match(/^(.*?)\s*[([]([^()[\]]*remaster[^()[\]]*)[)\]]\s*$/i);
  if (rem) return { base: normaliseName(rem[1]!), version: "remaster", featured };
  const sv = splitVersion(s);
  return { base: normaliseName(sv.title), version: normaliseVersion(sv.version), featured };
}

function artistScore(local: string[], cand: string[], featured: string[]): number {
  const L = local.map(normaliseName).filter(Boolean);
  const C = [...cand.map(normaliseName), ...featured].filter(Boolean);
  if (!L.length || !C.length) return 0;
  let hit = 0;
  for (const a of L) {
    const best = Math.max(...C.map((c) => similarity(a, c)));
    if (best >= 0.85) hit += 1;
    else if (best >= 0.7) hit += 0.5;
  }
  // Primary artist must be present.
  const primary = Math.max(...C.map((c) => similarity(L[0]!, c)));
  const base = hit / L.length;
  return primary < 0.7 ? Math.min(base, 0.3) : base;
}

const SUBSTANTIVE = /\b(remix|rmx|dub|instrumental|acapella|a cappella|karaoke|live|rework|vip|cover|reprise|beats)\b/;

/** 1 = same version; 0.6 = remaster; 0.3 = unclear (edit/extended vs untitled); 0 = different recording. */
export function versionAgreement(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) {
    const other = a || b;
    if (other === "remaster" || /remaster/.test(other)) return 0.6;
    return SUBSTANTIVE.test(other) ? 0 : 0.3;
  }
  return similarity(a, b) >= 0.8 ? 0.9 : 0;
}

function durationScore(a?: number | null, b?: number | null): number {
  if (!a || !b) return 0.5; // unknown → neutral
  const d = Math.abs(a - b) / 1000;
  if (d <= 2) return 1;
  if (d <= 5) return 0.85;
  if (d <= 10) return 0.6;
  if (d <= 30) return 0.25;
  return 0;
}

export function scoreCandidate(local: LocalRecording, c: ProviderCandidate): MatchResult {
  const reasons: string[] = [];
  const lv = splitVersion(local.title);
  const localBase = normaliseName(lv.title);
  const localVersion = normaliseVersion(local.version ?? lv.version);
  const pt = parseProviderTitle(c.name);

  const title = similarity(localBase, pt.base);
  const versionAgree = versionAgreement(localVersion, pt.version);
  const artist = artistScore(local.artists, c.artists, pt.featured);
  const duration = durationScore(local.durationMs, c.durationMs);
  const album = local.releaseTitle && c.albumName ? similarity(normaliseName(local.releaseTitle), normaliseName(c.albumName)) : 0.5;
  const isrcEq = !!(local.isrc && c.isrc && local.isrc.toUpperCase() === c.isrc.toUpperCase());

  let confidence: number;
  let method: MatchResult["method"] = "metadata";
  if (isrcEq) {
    method = "isrc";
    // ISRC is authoritative unless the metadata is wildly inconsistent (bad data).
    confidence = title >= 0.6 && duration >= 0.25 ? 0.99 : 0.75;
    if (confidence < 0.9) reasons.push("ISRC matches but title/duration disagree — review");
    else reasons.push("ISRC match");
  } else {
    confidence = 0.36 * title + 0.24 * artist + 0.18 * versionAgree + 0.14 * duration + 0.08 * album;
    if (title < 0.75) {
      confidence = Math.min(confidence, 0.6);
      reasons.push("title differs");
    }
    if (artist < 0.5) {
      confidence = Math.min(confidence, 0.55);
      reasons.push("artist differs");
    }
    if (versionAgree === 0) {
      confidence = Math.min(confidence, 0.6);
      reasons.push(`version differs (${localVersion || "original"} vs ${pt.version || "original"})`);
    } else if (versionAgree < 0.5) {
      confidence = Math.min(confidence, 0.85);
      reasons.push("version unclear");
    } else if (versionAgree < 0.9) {
      confidence = Math.min(confidence, 0.88);
      reasons.push("remastered version");
    }
    if (title < 0.95 && title >= 0.75) {
      confidence = Math.min(confidence, 0.89);
      reasons.push("title not exact");
    }
    if (duration < 0.85 && duration > 0 && local.durationMs && c.durationMs) {
      confidence = Math.min(confidence, 0.89);
      reasons.push("duration differs by >5s");
    }
    if (duration === 0) {
      confidence = Math.min(confidence, 0.65);
      reasons.push("duration differs by >30s");
    }
    if (!local.isrc) reasons.push("no local ISRC");
  }
  if (c.isPlayable === false) {
    confidence = Math.min(confidence, 0.85);
    reasons.push("not playable in market");
  }
  confidence = Math.round(confidence * 1000) / 1000;
  const decision: MatchDecision = confidence >= AUTO_THRESHOLD ? "auto" : confidence >= REVIEW_THRESHOLD ? "review" : "none";
  return {
    candidateId: c.id,
    uri: c.uri,
    confidence,
    decision,
    method,
    signals: { title, version: versionAgree, artist, duration, album, isrc: isrcEq ? 1 : 0 },
    reasons,
    modelVersion: MATCHING_MODEL_VERSION,
  };
}

/**
 * Choose the best candidate. If the top two are close and both ≥ review,
 * the result is downgraded to review (ambiguous).
 */
export function matchRecording(local: LocalRecording, candidates: ProviderCandidate[]): MatchResult {
  if (!candidates.length) return { candidateId: null, uri: null, confidence: 0, decision: "none", method: "none", signals: {}, reasons: ["no candidates"], modelVersion: MATCHING_MODEL_VERSION };
  const scored = candidates.map((c) => scoreCandidate(local, c)).sort((a, b) => b.confidence - a.confidence || (a.candidateId ?? "").localeCompare(b.candidateId ?? ""));
  const best = scored[0]!;
  const second = scored[1];
  if (second && best.method !== "isrc" && best.decision === "auto" && best.confidence - second.confidence < 0.03 && second.uri !== best.uri) {
    return { ...best, decision: "review", reasons: [...best.reasons, "ambiguous: multiple near-identical candidates"] };
  }
  if (best.decision === "none") return { ...best, candidateId: null, uri: null };
  return best;
}

/** Build a conservative Spotify search query (field filters, quotes stripped). */
export function buildSearchQuery(local: LocalRecording): string {
  if (local.isrc) return `isrc:${local.isrc.replace(/[^A-Za-z0-9]/g, "")}`;
  const clean = (s: string) => s.replace(/["']/g, "").replace(/\s+/g, " ").trim();
  const lv = splitVersion(local.title);
  return `track:${clean(lv.title)} artist:${clean(local.artists[0] ?? "")}`.slice(0, 250);
}

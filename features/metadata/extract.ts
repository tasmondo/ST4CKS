/**
 * Structured metadata extraction (spec §26).
 *
 * Progressive methods, cheapest and most reliable first:
 *   1. Structured JSON-LD / product-feed fields
 *   2. Source-specific parsing rules (configured per source)
 *   3. Deterministic text extraction
 * Optional OCR / AI-assisted extraction plug in behind the same output type
 * and are never required. Everything is validated with Zod before use.
 */
import { z } from "zod";
import { matchGenres } from "./genres";
import { splitVersion } from "./normalise";
import type { NormalisedSourceItem, RecommendationType } from "@/types/domain";

export const ExtractedTrack = z.object({
  position: z.string(),
  side: z.string().nullable(),
  title: z.string().min(1),
  version: z.string().nullable(),
  artists: z.array(z.string()).nullable(),
  durationMs: z.number().int().positive().nullable(),
  isrc: z.string().nullable(),
});
export type ExtractedTrack = z.infer<typeof ExtractedTrack>;

export const ExtractedRelease = z.object({
  artists: z.array(z.string().min(1)).min(1),
  title: z.string().min(1),
  label: z.string().nullable(),
  catalogueNumber: z.string().nullable(),
  barcode: z.string().nullable(),
  releaseDate: z.string().nullable(),
  releaseDatePrecision: z.enum(["day", "month", "year", "unknown"]),
  releaseType: z.enum(["single", "ep", "album", "compilation", "remix", "unknown"]),
  format: z.enum(["12in", "10in", "7in", "2x12in", "lp", "digital", "cassette", "unknown"]),
  edition: z.string().nullable(),
  genres: z.array(z.string()),
  genreVia: z.enum(["exact", "alias", "none"]),
  tracks: z.array(ExtractedTrack),
  artworkUrl: z.string().nullable(),
  recommendationType: z.enum(["stock_listing", "featured_new_release", "staff_recommendation"]),
  signals: z.object({
    reissue: z.boolean(),
    restock: z.boolean(),
    forthcoming: z.boolean(),
    newRelease: z.boolean(),
  }),
  method: z.enum(["structured", "rules", "text", "manual"]),
  /** Fields directly supplied by structured data (vs inferred from prose). */
  suppliedFields: z.array(z.string()),
  confidence: z.number().min(0).max(1),
});
export type ExtractedRelease = z.infer<typeof ExtractedRelease>;

export interface ExtractionResult {
  ok: boolean;
  release: ExtractedRelease | null;
  /** Why nothing usable was extracted (for review / audit). */
  reason?: string;
  relevant: boolean;
}

/* ------------------------------------------------------------------ */
/* Signals                                                             */
/* ------------------------------------------------------------------ */

const RE_REISSUE = /\b(re-?issue[sd]?|re-?press(?:ed|ing)?|remaster(?:ed)?|anniversary edition|re-?cut|back catalogue)\b/i;
const RE_RESTOCK = /\b(back in stock|restock(?:ed)?|re-?stocked|in stock again|fresh copies|more copies)\b/i;
const RE_FORTHCOMING = /\b(pre-?order|forthcoming|coming soon|out (?:on|next)\b)/i;
const RE_NEW = /\b(new release|new in|out now|just landed|new this week|brand new|fresh in|debut)\b/i;
const RE_STAFF = /\b(staff (?:pick|recommendation|favourite)|record of the week|shop pick|recommended|our pick|selector'?s choice|essential)\b/i;
const RE_FEATURED = /\b(featured|feature|highlight|spotlight|new this week|top pick)\b/i;
const RE_UNRELATED = /\b(t-?shirt|tote bag|gig tickets?|opening hours|closed for|gift card|slipmat sale|turntable cartridge|record bags?|stylus)\b/i;

function recommendationFrom(text: string, structured?: string | null): RecommendationType {
  const s = (structured ?? "").toLowerCase();
  if (s.includes("staff")) return "staff_recommendation";
  if (s.includes("feature")) return "featured_new_release";
  if (s === "stock" || s === "stock_listing") return "stock_listing";
  if (RE_STAFF.test(text)) return "staff_recommendation";
  if (RE_FEATURED.test(text)) return "featured_new_release";
  return "stock_listing";
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function parseReleaseDate(
  text: string,
  referenceYear: number,
): { date: string | null; precision: "day" | "month" | "year" | "unknown" } {
  // ISO date (only after a release-date cue to avoid picking up post dates)
  const iso = /(?:release(?:d| date)?|out|street date|available)\s*:?\s*(?:on\s*)?(\d{4})-(\d{2})-(\d{2})/i.exec(text);
  if (iso) return { date: `${iso[1]}-${iso[2]}-${iso[3]}`, precision: "day" };
  const dmy = /(?:release(?:d| date)?|out|street date|available)\s*:?\s*(?:on\s*)?(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?\s*(\d{4})?/i.exec(text);
  if (dmy) {
    const month = MONTHS[dmy[2]!.slice(0, 4).toLowerCase()] ?? MONTHS[dmy[2]!.slice(0, 3).toLowerCase()];
    if (month) {
      const year = dmy[3] ? Number(dmy[3]) : referenceYear;
      return { date: `${year}-${pad(month)}-${pad(Number(dmy[1]))}`, precision: "day" };
    }
  }
  const my = /(?:release(?:d| date)?|out)\s*:?\s*(?:in\s*)?([A-Za-z]{3,9})\s+(\d{4})/i.exec(text);
  if (my) {
    const month = MONTHS[my[1]!.slice(0, 3).toLowerCase()];
    if (month) return { date: `${my[2]}-${pad(month)}-01`, precision: "month" };
  }
  const y = /(?:release(?:d)?|originally released|first released)\s*:?\s*(?:in\s*)?(\d{4})\b/i.exec(text);
  if (y) return { date: `${y[1]}-01-01`, precision: "year" };
  return { date: null, precision: "unknown" };
}

/** ISO-8601 duration (PT6M12S) or m:ss → ms. */
export function parseDuration(v: unknown): number | null {
  if (typeof v === "number" && v > 0) return Math.round(v);
  if (typeof v !== "string") return null;
  const iso = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(v.trim());
  if (iso) {
    const ms = ((Number(iso[1] ?? 0) * 60 + Number(iso[2] ?? 0)) * 60 + Number(iso[3] ?? 0)) * 1000;
    return ms > 0 ? Math.round(ms) : null;
  }
  const mss = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (mss) return (Number(mss[1]) * 60 + Number(mss[2])) * 1000;
  return null;
}

/* ------------------------------------------------------------------ */
/* Format, type                                                        */
/* ------------------------------------------------------------------ */

export function parseFormat(text: string): ExtractedRelease["format"] {
  if (/\b2\s*x\s*12/i.test(text)) return "2x12in";
  if (/\b12\s*(?:"|''|”|in\b|inch)/i.test(text)) return "12in";
  if (/\b10\s*(?:"|''|”|in\b|inch)/i.test(text)) return "10in";
  if (/\b7\s*(?:"|''|”|in\b|inch)/i.test(text)) return "7in";
  if (/\bLP\b/.test(text)) return "lp";
  if (/\bcassette|tape\b/i.test(text)) return "cassette";
  if (/\bdigital|wav|download\b/i.test(text)) return "digital";
  return "unknown";
}

function parseReleaseType(text: string, trackCount: number): ExtractedRelease["releaseType"] {
  if (/\bremix(?:es)? (?:ep|12|package)|\bremixes\b/i.test(text)) return "remix";
  if (/\b(compilation|various artists|v\/a)\b/i.test(text)) return "compilation";
  if (/\b(album|LP)\b/.test(text)) return "album";
  if (/\bEP\b/.test(text)) return "ep";
  if (/\bsingle\b/i.test(text)) return "single";
  if (trackCount >= 7) return "album";
  if (trackCount >= 3) return "ep";
  if (trackCount >= 1) return "single";
  return "unknown";
}

function editionFrom(text: string): string | null {
  const m = /\b(limited (?:edition|clear vinyl|coloured vinyl)|clear vinyl|coloured vinyl|marbled vinyl|test pressing|white label|hand-?stamped)\b/i.exec(text);
  return m ? m[1]!.replace(/\b\w/g, (c) => c.toUpperCase()) : null;
}

/* ------------------------------------------------------------------ */
/* Track lists                                                         */
/* ------------------------------------------------------------------ */

const TRACK_LINE = /^\s*([A-D][1-9]|[1-9]\d?)[.):\s-]+\s*(?:(.+?)\s+[–—-]\s+)?(.+?)(?:\s+[([]?(\d{1,2}:\d{2})[)\]]?)?\s*$/;

export function parseTrackLines(text: string): ExtractedTrack[] {
  const tracks: ExtractedTrack[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = TRACK_LINE.exec(line);
    if (!m) continue;
    const pos = m[1]!.toUpperCase();
    // Ignore lines that are clearly prose
    if (m[3]!.length > 90) continue;
    const { title, version } = splitVersion(m[3]!);
    tracks.push({
      position: pos,
      side: /^[A-D]/.test(pos) ? pos[0]! : null,
      title,
      version,
      artists: m[2] ? splitArtists(m[2]) : null,
      durationMs: m[4] ? parseDuration(m[4]) : null,
      isrc: null,
    });
  }
  return tracks;
}

function splitArtists(s: string): string[] {
  return s
    .split(/\s*(?:,|&|\bx\b|\band\b|\bfeat\.?|\bft\.?)\s*/i)
    .map((a) => a.trim())
    .filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* Headline: "Artist – Title [LABEL CAT]"                              */
/* ------------------------------------------------------------------ */

const HEADLINE = /^\s*(?:(?:new|new in|just landed|fresh in|staff pick|record of the week|restock|repress|back in stock|pre-?order|featured)\s*[:|-]\s*)?(.+?)\s+[–—-]\s+(.+?)(?:\s*[[(]([^\])]+?)[\])])?\s*$/i;
const CAT_IN_LABEL = /^(.*?)[\s,]+([A-Z]{2,8}[- ]?\d{1,4}[A-Z]?)$/;

function parseHeadline(line: string) {
  const m = HEADLINE.exec(line);
  if (!m) return null;
  let label: string | null = null;
  let cat: string | null = null;
  if (m[3]) {
    const lc = CAT_IN_LABEL.exec(m[3].trim());
    if (lc) {
      label = lc[1]!.trim() || null;
      cat = lc[2]!.trim();
    } else label = m[3].trim();
  }
  const title = m[2]!.replace(/\s+(EP|LP|12"|12”)$/i, (x) => x).trim();
  return { artists: splitArtists(m[1]!), title, label, cat };
}

/* ------------------------------------------------------------------ */
/* Structured (JSON-LD / product feed)                                 */
/* ------------------------------------------------------------------ */

function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function nameOf(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (v && typeof v === "object" && "name" in v && typeof (v as { name: unknown }).name === "string")
    return (v as { name: string }).name;
  return null;
}

function extractStructured(s: Record<string, unknown>, item: NormalisedSourceItem, refYear: number) {
  const supplied: string[] = [];
  const artists = asArray(s.byArtist as unknown).map(nameOf).filter((x): x is string => !!x);
  if (artists.length) supplied.push("artist");
  const title = typeof s.name === "string" ? s.name : null;
  if (title) supplied.push("title");
  const label = nameOf(s.recordLabel);
  if (label) supplied.push("label");
  const cat = typeof s.catalogNumber === "string" ? s.catalogNumber : null;
  if (cat) supplied.push("catalogueNumber");
  const barcode = typeof s.gtin13 === "string" ? s.gtin13 : typeof s.gtin === "string" ? s.gtin : null;
  let releaseDate: string | null = null;
  let precision: ExtractedRelease["releaseDatePrecision"] = "unknown";
  if (typeof s.datePublished === "string") {
    const d = s.datePublished;
    if (/^\d{4}-\d{2}-\d{2}/.test(d)) {
      releaseDate = d.slice(0, 10);
      precision = "day";
    } else if (/^\d{4}-\d{2}$/.test(d)) {
      releaseDate = `${d}-01`;
      precision = "month";
    } else if (/^\d{4}$/.test(d)) {
      releaseDate = `${d}-01-01`;
      precision = "year";
    }
    if (releaseDate) supplied.push("releaseDate");
  } else {
    const parsed = parseReleaseDate(item.text, refYear);
    releaseDate = parsed.date;
    precision = parsed.precision;
  }
  const trackNodes = asArray(
    (s.track as { itemListElement?: unknown[] } | unknown[] | undefined) &&
      (Array.isArray(s.track) ? s.track : ((s.track as { itemListElement?: unknown[] }).itemListElement ?? [])),
  ) as Array<Record<string, unknown>>;
  const tracks: ExtractedTrack[] = trackNodes
    .map((t, i) => {
      const node = (t.item as Record<string, unknown>) ?? t;
      const rawTitle = typeof node.name === "string" ? node.name : "";
      const { title: tt, version } = splitVersion(rawTitle);
      const pos = typeof t.position === "string" ? t.position : typeof node.position === "string" ? node.position : String(i + 1);
      return {
        position: pos,
        side: /^[A-D]/i.test(pos) ? pos[0]!.toUpperCase() : null,
        title: tt,
        version: typeof node.version === "string" ? node.version : version,
        artists: asArray(node.byArtist as unknown).map(nameOf).filter((x): x is string => !!x) || null,
        durationMs: parseDuration(node.duration),
        isrc: typeof node.isrcCode === "string" ? node.isrcCode : null,
      };
    })
    .filter((t) => t.title.length > 0)
    .map((t) => ({ ...t, artists: t.artists && t.artists.length ? t.artists : null }));
  if (tracks.length) supplied.push("tracks");
  const genreTags = asArray(s.genre as string | string[]);
  const formatRaw = typeof s.musicReleaseFormat === "string" ? s.musicReleaseFormat : "";
  const typeRaw = typeof s.albumReleaseType === "string" ? s.albumReleaseType : "";
  return { supplied, artists, title, label, cat, barcode, releaseDate, precision, tracks, genreTags, formatRaw, typeRaw };
}

const TYPE_MAP: Record<string, ExtractedRelease["releaseType"]> = {
  singlerelease: "single",
  eprelease: "ep",
  albumrelease: "album",
  compilationalbum: "compilation",
  remixalbum: "remix",
};

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export function extractRelease(item: NormalisedSourceItem): ExtractionResult {
  const fullText = `${item.title}\n${item.text}`;
  const refYear = Number(item.publishedAt.slice(0, 4));
  const s = item.structured;

  let artists: string[] = [];
  let title: string | null = null;
  let label: string | null = null;
  let cat: string | null = null;
  let barcode: string | null = null;
  let releaseDate: string | null = null;
  let precision: ExtractedRelease["releaseDatePrecision"] = "unknown";
  let tracks: ExtractedTrack[] = [];
  let genreTags: string[] = [];
  let method: ExtractedRelease["method"] = "text";
  let supplied: string[] = [];
  let typeRaw = "";
  let formatRaw = "";
  let recoStructured: string | null = null;

  if (s && (s["@type"] === "MusicAlbum" || s["@type"] === "MusicRelease" || s["@type"] === "Product")) {
    const r = extractStructured(s, item, refYear);
    method = "structured";
    ({ artists, title, label, cat, barcode, releaseDate, precision, tracks, genreTags, typeRaw, formatRaw } = {
      ...r,
    });
    supplied = r.supplied;
    recoStructured = typeof s["cr4tes:recommendation"] === "string" ? (s["cr4tes:recommendation"] as string) : null;
    if (s["@type"] === "MusicAlbum" && s["cr4tes:method"] === "manual") method = "manual";
  }

  // Deterministic text fallback for anything missing.
  if (!artists.length || !title) {
    const headline = item.title ? parseHeadline(item.title) : null;
    const firstLine = !headline ? parseHeadline(item.text.split(/\r?\n/)[0] ?? "") : null;
    const h = headline ?? firstLine;
    if (h) {
      artists = artists.length ? artists : h.artists;
      title = title ?? h.title;
      label = label ?? h.label;
      cat = cat ?? h.cat;
    }
  }
  if (!label) {
    const lm = /\blabel\s*:\s*([^\n|]+?)(?:\s*\||\n|$)/i.exec(item.text);
    if (lm) label = lm[1]!.trim();
  }
  if (!cat) {
    const cm = /\bcat(?:alogue)?\.?\s*(?:no\.?|number)?\s*:\s*([A-Z0-9-]+)/i.exec(item.text);
    if (cm) cat = cm[1]!.trim();
  }
  if (!releaseDate) {
    const d = parseReleaseDate(fullText, refYear);
    releaseDate = d.date;
    precision = d.precision;
  }
  if (!tracks.length) tracks = parseTrackLines(item.text);

  const relevantByText =
    RE_NEW.test(fullText) || RE_STAFF.test(fullText) || RE_REISSUE.test(fullText) || RE_RESTOCK.test(fullText) ||
    RE_FORTHCOMING.test(fullText) || tracks.length > 0 || method !== "text";
  const unrelated = RE_UNRELATED.test(fullText) && tracks.length === 0 && method === "text";

  if (unrelated || !artists.length || !title) {
    return {
      ok: false,
      release: null,
      relevant: !unrelated && relevantByText,
      reason: unrelated ? "Unrelated product or promotional content" : "No artist/title could be identified",
    };
  }

  const genreMatches = matchGenres([...genreTags, fullText]);
  const genres = genreMatches.map((g) => g.genreId);
  const genreVia: ExtractedRelease["genreVia"] = genreMatches.some((g) => g.via === "exact")
    ? "exact"
    : genreMatches.length
      ? "alias"
      : "none";

  const format = formatRaw ? parseFormat(formatRaw.replace(/VinylFormat/i, "") + " " + fullText) : parseFormat(fullText);
  const releaseType = TYPE_MAP[typeRaw.toLowerCase()] ?? parseReleaseType(fullText, tracks.length);

  let confidence = method === "structured" || method === "manual" ? 0.6 : 0.35;
  if (label) confidence += 0.08;
  if (cat) confidence += 0.08;
  if (releaseDate && precision === "day") confidence += 0.1;
  if (tracks.length) confidence += 0.1;
  if (genres.length) confidence += 0.04;

  const candidate = {
    artists,
    title: title!,
    label,
    catalogueNumber: cat,
    barcode,
    releaseDate,
    releaseDatePrecision: precision,
    releaseType,
    format,
    edition: editionFrom(fullText),
    genres,
    genreVia,
    tracks,
    artworkUrl: item.imageUrls[0] ?? (typeof s?.image === "string" ? (s.image as string) : null),
    recommendationType: recommendationFrom(fullText, recoStructured),
    signals: {
      reissue: RE_REISSUE.test(fullText),
      restock: RE_RESTOCK.test(fullText),
      forthcoming: RE_FORTHCOMING.test(fullText),
      newRelease: RE_NEW.test(fullText),
    },
    method,
    suppliedFields: supplied,
    confidence: Math.min(1, Number(confidence.toFixed(2))),
  };
  const parsed = ExtractedRelease.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, release: null, relevant: true, reason: `Validation failed: ${parsed.error.issues[0]?.message}` };
  }
  return { ok: true, release: parsed.data, relevant: true };
}

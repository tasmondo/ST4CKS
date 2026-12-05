/* eslint-disable @typescript-eslint/no-explicit-any -- untyped XML / JSON-LD / Graph API payloads are narrowed field by field below. */
/**
 * Source adapters (spec §22–23). Every adapter exposes the same contract:
 * configuration validation, permission verification, retrieval (incremental,
 * with conditional HTTP where supported), normalisation, error reporting and
 * retry guidance. Parsing is separated from retrieval so fixture-backed
 * demo/test runs exercise exactly the same parsers as live retrieval.
 */
import * as cheerio from "cheerio";
import { XMLParser } from "fast-xml-parser";
import type { AdapterType, DiscoverySource, NormalisedSourceItem } from "@/types/domain";
import { htmlToText } from "@/lib/security/sanitize";
import { stableHash } from "@/features/metadata/normalise";

export interface RawFetch {
  status: number;
  body: string;
  headers: Record<string, string>;
}

/** Fetcher abstraction: live = safeFetch (SSRF-guarded); demo/test = fixtures. */
export type Fetcher = (url: string, init: { headers: Record<string, string> }) => Promise<RawFetch>;

export interface RetrievalContext {
  fetcher: Fetcher;
  now: Date;
  etag?: string | null;
  lastModified?: string | null;
}

export type RetrievalStatus = "ok" | "not_modified" | "error" | "rate_limited" | "blocked";

export interface RetrievalResult {
  status: RetrievalStatus;
  items: NormalisedSourceItem[];
  etag?: string | null;
  lastModified?: string | null;
  error?: string;
  retryAfterSeconds?: number;
  retryable?: boolean;
}

export interface SourceAdapter {
  type: AdapterType;
  validateConfig(source: DiscoverySource): string[];
  verifyPermission(source: DiscoverySource): { ok: boolean; reason: string };
  parse(source: DiscoverySource, body: string, retrievedAt: Date): NormalisedSourceItem[];
  retrieve(source: DiscoverySource, ctx: RetrievalContext): Promise<RetrievalResult>;
}

function hashItem(parts: unknown[]): string {
  return stableHash(JSON.stringify(parts));
}

function baseItem(source: DiscoverySource, retrievedAt: Date, partial: Partial<NormalisedSourceItem>): NormalisedSourceItem {
  const title = partial.title ?? "";
  const text = partial.text ?? "";
  const structured = partial.structured ?? null;
  return {
    sourceId: source.id,
    shopId: source.shopId,
    externalIdentifier: partial.externalIdentifier ?? null,
    canonicalUrl: partial.canonicalUrl ?? null,
    publishedAt: partial.publishedAt ?? retrievedAt.toISOString(),
    retrievedAt: retrievedAt.toISOString(),
    title,
    text,
    structured,
    imageUrls: partial.imageUrls ?? [],
    contentHash: hashItem([title, text, structured]),
  };
}

function toIso(v: unknown, fallback: Date): string {
  if (typeof v === "string" || typeof v === "number") {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return fallback.toISOString();
}

function permission(source: DiscoverySource) {
  if (!source.enabled) return { ok: false, reason: "Source disabled by administrator" };
  if (source.permissionStatus === "permitted" || source.permissionStatus === "permitted_with_conditions")
    return { ok: true, reason: source.permissionBasis ?? "Permitted" };
  return { ok: false, reason: `Permission status: ${source.permissionStatus}` };
}

function commonValidate(source: DiscoverySource): string[] {
  const errors: string[] = [];
  if (!source.endpoint) errors.push("Endpoint is required");
  if (source.refreshIntervalMinutes < 60) errors.push("Refresh interval must be at least 60 minutes");
  return errors;
}

async function httpRetrieve(adapter: SourceAdapter, source: DiscoverySource, ctx: RetrievalContext): Promise<RetrievalResult> {
  const perm = adapter.verifyPermission(source);
  if (!perm.ok) return { status: "blocked", items: [], error: perm.reason, retryable: false };
  const headers: Record<string, string> = {};
  if (ctx.etag) headers["if-none-match"] = ctx.etag;
  if (ctx.lastModified) headers["if-modified-since"] = ctx.lastModified;
  try {
    const res = await ctx.fetcher(source.endpoint, { headers });
    if (res.status === 304) return { status: "not_modified", items: [], etag: ctx.etag, lastModified: ctx.lastModified };
    if (res.status === 429) {
      const ra = Number(res.headers["retry-after"] ?? 3600);
      return { status: "rate_limited", items: [], error: "Rate limited by source", retryAfterSeconds: Number.isFinite(ra) ? ra : 3600, retryable: true };
    }
    if (res.status === 401 || res.status === 403) return { status: "blocked", items: [], error: `Access denied (${res.status}) — not bypassing`, retryable: false };
    if (res.status >= 500) return { status: "error", items: [], error: `Source server error ${res.status}`, retryable: true };
    if (res.status !== 200) return { status: "error", items: [], error: `Unexpected status ${res.status}`, retryable: res.status === 408 };
    const items = adapter.parse(source, res.body, ctx.now);
    return { status: "ok", items, etag: res.headers["etag"] ?? null, lastModified: res.headers["last-modified"] ?? null };
  } catch (e) {
    return { status: "error", items: [], error: e instanceof Error ? e.message : String(e), retryable: !(e instanceof Error && e.name === "DisallowedDestinationError") };
  }
}

/* ------------------------------------------------------------------ */
/* RSS / Atom                                                          */
/* ------------------------------------------------------------------ */

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  processEntities: true,
  htmlEntities: true,
  // fast-xml-parser does not resolve external entities or DTDs (XXE-safe).
  ignoreDeclaration: true,
  ignorePiTags: true,
});

function arr<T>(v: T | T[] | undefined): T[] {
  return v == null ? [] : Array.isArray(v) ? v : [v];
}

function textOf(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (typeof v === "object" && "#text" in (v as Record<string, unknown>)) return String((v as Record<string, unknown>)["#text"]);
  return "";
}

export function parseFeed(source: DiscoverySource, body: string, retrievedAt: Date): NormalisedSourceItem[] {
  if (/<!DOCTYPE[^>]*\[/i.test(body) || /<!ENTITY/i.test(body)) throw new Error("Feed contains a DTD/entity declaration — rejected");
  const doc = xml.parse(body) as Record<string, any>;
  if (doc.rss?.channel) {
    return arr(doc.rss.channel.item).map((it: any) => {
      const description = htmlToText(textOf(it.description) || textOf(it["content:encoded"]));
      const categories = arr(it.category).map(textOf).filter(Boolean);
      return baseItem(source, retrievedAt, {
        externalIdentifier: textOf(it.guid) || null,
        canonicalUrl: textOf(it.link) || null,
        publishedAt: toIso(textOf(it.pubDate), retrievedAt),
        title: htmlToText(textOf(it.title)),
        text: categories.length ? `${description}\nTags: ${categories.join(", ")}` : description,
        imageUrls: arr(it.enclosure).map((e: any) => e?.["@_url"]).filter(Boolean),
      });
    });
  }
  if (doc.feed) {
    return arr(doc.feed.entry).map((e: any) => {
      const link = arr(e.link).find((l: any) => !l["@_rel"] || l["@_rel"] === "alternate");
      return baseItem(source, retrievedAt, {
        externalIdentifier: textOf(e.id) || null,
        canonicalUrl: link?.["@_href"] ?? null,
        publishedAt: toIso(textOf(e.published) || textOf(e.updated), retrievedAt),
        title: htmlToText(textOf(e.title)),
        text: htmlToText(textOf(e.content) || textOf(e.summary)),
      });
    });
  }
  throw new Error("Not an RSS or Atom document");
}

export const rssAdapter: SourceAdapter = {
  type: "rss",
  validateConfig: commonValidate,
  verifyPermission: permission,
  parse: parseFeed,
  retrieve(source, ctx) {
    return httpRetrieve(this, source, ctx);
  },
};
export const atomAdapter: SourceAdapter = { ...rssAdapter, type: "atom" };

/* ------------------------------------------------------------------ */
/* Website JSON-LD                                                     */
/* ------------------------------------------------------------------ */

const PRODUCT_TYPES = new Set(["MusicAlbum", "MusicRelease", "Product"]);

export function parseJsonLdPage(source: DiscoverySource, body: string, retrievedAt: Date): NormalisedSourceItem[] {
  const $ = cheerio.load(body);
  const canonical = $('link[rel="canonical"]').attr("href") ?? null;
  const out: NormalisedSourceItem[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    let data: unknown;
    try {
      data = JSON.parse($(el).text());
    } catch {
      return;
    }
    const nodes: any[] = [];
    const visit = (n: any) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach(visit);
      if (n["@graph"]) visit(n["@graph"]);
      if (n["@type"] === "ItemList") arr(n.itemListElement).forEach((li: any) => visit(li.item ?? li));
      if (PRODUCT_TYPES.has(n["@type"])) nodes.push(n);
    };
    visit(data);
    for (const n of nodes) {
      const { description, ...structured } = n;
      out.push(
        baseItem(source, retrievedAt, {
          externalIdentifier: n.sku ?? n["@id"] ?? null,
          canonicalUrl: n.url ?? canonical,
          publishedAt: toIso(n.dateModified ?? n.dateCreated, retrievedAt),
          title: [arr(n.byArtist).map((a: any) => a?.name ?? a).join(" & "), n.name].filter(Boolean).join(" – "),
          text: htmlToText(String(description ?? "")),
          structured,
          imageUrls: arr(n.image).filter((x: unknown) => typeof x === "string"),
        }),
      );
    }
  });
  return out;
}

export const websiteJsonLdAdapter: SourceAdapter = {
  type: "website_jsonld",
  validateConfig: commonValidate,
  verifyPermission: permission,
  parse: parseJsonLdPage,
  retrieve(source, ctx) {
    return httpRetrieve(this, source, ctx);
  },
};

/* ------------------------------------------------------------------ */
/* Newsletter (manual EML/text import)                                 */
/* ------------------------------------------------------------------ */

export function parseNewsletter(source: DiscoverySource, body: string, retrievedAt: Date): NormalisedSourceItem[] {
  const [headerPart, ...rest] = body.replace(/\r\n/g, "\n").split("\n\n");
  const headers: Record<string, string> = {};
  for (const line of (headerPart ?? "").split("\n")) {
    const m = /^([A-Za-z-]+):\s*(.*)$/.exec(line);
    if (m) headers[m[1]!.toLowerCase()] = m[2]!;
  }
  const isEml = "date" in headers || "subject" in headers;
  const content = isEml ? rest.join("\n\n") : body;
  const date = toIso(headers["date"], retrievedAt);
  const messageId = headers["message-id"] ?? `${source.id}:${stableHash(content)}`;
  const text = /<html|<p>|<br/i.test(content) ? htmlToText(content) : content;
  return text
    .split(/\n\s*(?:-{3,}|\*\s\*\s\*)\s*\n/)
    .map((b) => b.trim())
    .filter((b) => b.length > 0)
    .map((block, i) => {
      const lines = block.split("\n");
      const recoLine = /^(staff pick|record of the week|featured|new in)\s*$/i.test(lines[0] ?? "") ? lines.shift() : null;
      const title = lines.shift() ?? "";
      return baseItem(source, retrievedAt, {
        externalIdentifier: `${messageId}#${i}`,
        canonicalUrl: null,
        publishedAt: date,
        title,
        text: [recoLine, ...lines].filter(Boolean).join("\n"),
      });
    });
}

export const newsletterAdapter: SourceAdapter = {
  type: "newsletter",
  validateConfig: (s) => (s.endpoint ? [] : ["Import location is required"]),
  verifyPermission: permission,
  parse: parseNewsletter,
  retrieve(source, ctx) {
    return httpRetrieve(this, source, ctx);
  },
};

/* ------------------------------------------------------------------ */
/* CSV manual submissions                                              */
/* ------------------------------------------------------------------ */

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim()));
}

export const CSV_COLUMNS = ["artist", "title", "label", "catalogue_number", "release_date", "format", "genres", "tracks", "recommendation", "url", "observed_at"] as const;

export function parseCsvSubmission(source: DiscoverySource, body: string, retrievedAt: Date): NormalisedSourceItem[] {
  if (body.length > 1_000_000) throw new Error("CSV import too large (1 MB limit)");
  const [head, ...rows] = parseCsv(body);
  if (!head) return [];
  const idx = Object.fromEntries(head.map((h, i) => [h.trim().toLowerCase(), i]));
  for (const c of ["artist", "title"]) if (!(c in idx)) throw new Error(`CSV missing required column: ${c}`);
  return rows.map((r, n) => {
    const get = (k: string) => (idx[k] !== undefined ? (r[idx[k]!] ?? "").trim() : "");
    const tracks = get("tracks")
      .split("|")
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => {
        const m = /^([A-D]?\d+)\s*[.:]\s*(.+)$/.exec(t);
        return m ? { position: m[1], name: m[2] } : { name: t };
      });
    const structured = {
      "@type": "MusicAlbum",
      "cr4tes:method": "manual",
      name: get("title"),
      byArtist: get("artist").split(/\s*&\s*/).map((name) => ({ name })),
      recordLabel: get("label") ? { name: get("label") } : undefined,
      catalogNumber: get("catalogue_number") || undefined,
      datePublished: get("release_date") || undefined,
      musicReleaseFormat: get("format") || undefined,
      genre: get("genres") ? get("genres").split(";").map((g) => g.trim()) : undefined,
      track: tracks.length ? { "@type": "ItemList", itemListElement: tracks.map((t, i) => ({ position: t.position ?? String(i + 1), item: { "@type": "MusicRecording", name: t.name } })) } : undefined,
      "cr4tes:recommendation": get("recommendation") || undefined,
    };
    return baseItem(source, retrievedAt, {
      externalIdentifier: `${source.id}:row:${stableHash(r.join("|"))}`,
      canonicalUrl: get("url") || null,
      publishedAt: toIso(get("observed_at"), retrievedAt),
      title: `${get("artist")} – ${get("title")}`,
      text: get("recommendation") ? `Recommendation: ${get("recommendation")}` : "",
      structured: JSON.parse(JSON.stringify(structured)),
    });
  });
}

export const csvAdapter: SourceAdapter = {
  type: "csv",
  validateConfig: (s) => (s.endpoint ? [] : ["Import location is required"]),
  verifyPermission: permission,
  parse: parseCsvSubmission,
  retrieve(source, ctx) {
    return httpRetrieve(this, source, ctx);
  },
};
export const manualAdapter: SourceAdapter = { ...csvAdapter, type: "manual" };

/* ------------------------------------------------------------------ */
/* Instagram (official Meta Graph API only)                            */
/* ------------------------------------------------------------------ */

/**
 * Parses an Instagram Graph API media listing (`{ data: [{ id, caption,
 * media_url, permalink, timestamp }] }`). Live retrieval requires
 * ENABLE_META_INGESTION, a Meta app and an access token for an account that
 * has authorised access (or eligible Business Discovery). No scraping.
 */
export function parseInstagramMedia(source: DiscoverySource, body: string, retrievedAt: Date): NormalisedSourceItem[] {
  const data = JSON.parse(body) as { data?: Array<Record<string, string>>; business_discovery?: { media?: { data?: Array<Record<string, string>> } } };
  const media = data.data ?? data.business_discovery?.media?.data ?? [];
  return media.map((m) => {
    const caption = m.caption ?? "";
    const [first, ...rest] = caption.split("\n");
    return baseItem(source, retrievedAt, {
      externalIdentifier: m.id ?? null,
      canonicalUrl: m.permalink ?? null,
      publishedAt: toIso(m.timestamp, retrievedAt),
      title: first ?? "",
      text: rest.join("\n"),
      imageUrls: m.media_url ? [m.media_url] : [],
    });
  });
}

export const instagramAdapter: SourceAdapter = {
  type: "instagram_graph",
  validateConfig: (s) => {
    const errors: string[] = [];
    if (!s.configuration["igUserId"] && !s.configuration["businessDiscoveryUsername"]) errors.push("igUserId or businessDiscoveryUsername is required");
    return errors;
  },
  verifyPermission: (s) => {
    const base = permission(s);
    if (!base.ok) return base;
    if (s.origin === "live" && process.env.ENABLE_META_INGESTION !== "true") return { ok: false, reason: "Meta ingestion is disabled (ENABLE_META_INGESTION=false)" };
    return base;
  },
  parse: parseInstagramMedia,
  retrieve(source, ctx) {
    return httpRetrieve(this, source, ctx);
  },
};

export const productFeedAdapter: SourceAdapter = {
  type: "product_feed",
  validateConfig: commonValidate,
  verifyPermission: permission,
  parse: (source, body, at) => {
    const products = JSON.parse(body) as Array<Record<string, unknown>>;
    return products.map((p) =>
      baseItem(source, at, {
        externalIdentifier: String(p.sku ?? p.id ?? ""),
        canonicalUrl: typeof p.url === "string" ? p.url : null,
        publishedAt: toIso(p.listedAt, at),
        title: String(p.name ?? ""),
        text: htmlToText(String(p.description ?? "")),
        structured: { "@type": "MusicAlbum", ...p },
      }),
    );
  },
  retrieve(source, ctx) {
    return httpRetrieve(this, source, ctx);
  },
};

export const ADAPTERS: Record<AdapterType, SourceAdapter> = {
  rss: rssAdapter,
  atom: atomAdapter,
  product_feed: productFeedAdapter,
  website_jsonld: websiteJsonLdAdapter,
  website_rules: websiteJsonLdAdapter,
  instagram_graph: instagramAdapter,
  newsletter: newsletterAdapter,
  manual: manualAdapter,
  csv: csvAdapter,
};

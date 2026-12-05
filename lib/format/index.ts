export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "–:––";
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function formatDate(iso: string | null | undefined, precision: string = "day"): string {
  if (!iso) return "Date unknown";
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  if (precision === "year") return String(d.getUTCFullYear());
  if (precision === "month") return d.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export const RECOMMENDATION_LABEL: Record<string, string> = {
  stock_listing: "In stock",
  featured_new_release: "Featured new release",
  staff_recommendation: "Staff pick",
};

export const SOURCE_LABEL: Record<string, string> = {
  rss: "RSS feed",
  atom: "Atom feed",
  website_jsonld: "Website",
  newsletter: "Newsletter",
  csv: "Shop CSV",
  manual: "Manual submission",
  instagram_graph: "Instagram (Graph API)",
  product_feed: "Product feed",
};

export function artistLine(a: string[]): string {
  return a.length <= 2 ? a.join(" & ") : `${a.slice(0, -1).join(", ")} & ${a[a.length - 1]}`;
}

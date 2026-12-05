/**
 * Generate the fictional demonstration world: shops, sources, raw source
 * fixtures (in each adapter's native format), original sleeve artwork and
 * labelled benchmark truth. Run `npm run ingest:demo` afterwards to process
 * the fixtures through the real pipeline.
 *
 *   npm run demo:generate
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildWorld, DEMO_WEEKS, type DemoPost, type DemoRelease, type DemoShop } from "./demo/world";
import { renderBackSleeve, renderSleeve } from "./demo/artwork";
import type { DiscoverySource, RecordShop } from "@/types/domain";

const ROOT = path.resolve(import.meta.dirname, "..");
const FIX = path.join(ROOT, "fixtures/demo");
const ART = path.join(ROOT, "public/artwork/sleeves");

const world = buildWorld();
const relByKey = new Map(world.releases.map((r) => [r.key, r]));
const shopById = new Map(world.shops.map((s) => [s.id, s]));

rmSync(path.join(FIX, "sources"), { recursive: true, force: true });
rmSync(ART, { recursive: true, force: true });
mkdirSync(ART, { recursive: true });
mkdirSync(path.join(FIX, "sources"), { recursive: true });

/* ---------------- Artwork ---------------- */
const slug = (r: DemoRelease) => `${r.key}-${r.cat.toLowerCase()}`;
for (const r of world.releases) {
  if (!r.hasArtwork) continue;
  const spec = { seed: r.seed, style: r.style, artist: r.artists.join(" & "), title: r.title, label: r.label, cat: r.cat };
  writeFileSync(path.join(ART, `${slug(r)}.svg`), renderSleeve(spec));
  if (r.hasBack) writeFileSync(path.join(ART, `${slug(r)}-back.svg`), renderBackSleeve(spec, r.tracks));
}
const artUrl = (r: DemoRelease) => (r.hasArtwork ? `/artwork/sleeves/${slug(r)}.svg` : null);

/* ---------------- Shops & sources ---------------- */
const shops: RecordShop[] = world.shops.map((s) => ({
  id: s.id,
  name: s.name,
  town: s.town,
  region: s.region as RecordShop["region"],
  website: `https://${s.slug}.demo-shop.invalid`,
  socialHandles: { instagram: `@${s.handle}` },
  genreSpecialisms: s.specialisms,
  independenceStatus: s.independence,
  activeStatus: "active",
  origin: "demo",
  blurb: s.blurb,
}));

const adapterFor: Record<DemoShop["kind"], DiscoverySource["adapterType"]> = {
  rss: "rss",
  website_jsonld: "website_jsonld",
  newsletter: "newsletter",
  instagram_graph: "instagram_graph",
  csv: "csv",
};

const sources: DiscoverySource[] = world.shops.map((s) => ({
  id: `src_${s.slug}_${s.kind}`,
  shopId: s.id,
  adapterType: adapterFor[s.kind],
  endpoint: `fixture://demo/src_${s.slug}_${s.kind}/{week}`,
  configuration: s.kind === "instagram_graph" ? { igUserId: `demo-${s.slug}`, simulated: true } : {},
  permissionStatus: "permitted",
  permissionBasis: "Fictional demonstration source (no real permission implied)",
  refreshIntervalMinutes: 360,
  enabled: true,
  operationalStatus: "unknown",
  lastSuccessfulIngestion: null,
  sourceQuality: s.kind === "website_jsonld" || s.kind === "csv" ? 0.9 : s.kind === "rss" ? 0.75 : 0.55,
  origin: "demo",
}));
// A source that fails (server error) in one snapshot — must not block others (DISC-11).
sources.push({
  id: "src_furnace_website_jsonld",
  shopId: "shop_furnace",
  adapterType: "website_jsonld",
  endpoint: "fixture://demo/src_furnace_website_jsonld/{week}",
  configuration: {},
  permissionStatus: "permitted",
  permissionBasis: "Fictional demonstration source",
  refreshIntervalMinutes: 360,
  enabled: true,
  operationalStatus: "unknown",
  lastSuccessfulIngestion: null,
  sourceQuality: 0.5,
  origin: "demo",
});
// A disabled, unreviewed source — must never be processed.
sources.push({
  id: "src_tidemark_instagram_graph",
  shopId: "shop_tidemark",
  adapterType: "instagram_graph",
  endpoint: "fixture://demo/src_tidemark_instagram_graph/{week}",
  configuration: { igUserId: "demo-tidemark", simulated: true },
  permissionStatus: "unreviewed",
  permissionBasis: null,
  refreshIntervalMinutes: 360,
  enabled: false,
  operationalStatus: "disabled",
  lastSuccessfulIngestion: null,
  sourceQuality: 0.4,
  origin: "demo",
});

/* ---------------- Text rendering helpers ---------------- */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function dmy(d: string, long = false) {
  const [y, m, day] = d.split("-").map(Number) as [number, number, number];
  return `${day} ${(long ? LONG : MONTHS)[m - 1]} ${y}`;
}
const fmtDur = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, "0")}`;
const isoDur = (ms: number) => `PT${Math.floor(ms / 60000)}M${Math.round((ms % 60000) / 1000)}S`;
const fmtLabel: Record<DemoRelease["format"], string> = { "12in": '12"', "2x12in": '2x12" LP', "7in": '7"', "10in": '10"' };

function artistsFor(r: DemoRelease, p: DemoPost) {
  return p.variant === "alt_title" && r.artists.length > 1 ? [...r.artists].reverse() : r.artists;
}
function titleFor(r: DemoRelease, p: DemoPost) {
  return p.variant === "alt_title" ? r.title.replace(/ EP$/, "") : r.title;
}
function dateSentence(r: DemoRelease, p: DemoPost, long = false): string | null {
  switch (p.variant) {
    case "no_date":
      return null;
    case "month_only": {
      const [y, m] = r.releaseDate.split("-").map(Number) as [number, number];
      return `Released ${MONTHS[m - 1]} ${y}`;
    }
    case "year_only":
      return `Released ${r.releaseDate.slice(0, 4)}`;
    case "conflict":
      return `Brand new repress, out ${dmy(r.releaseDate)}`;
  }
  switch (r.category) {
    case "reissue":
      return `Repress of the ${r.releaseDate.slice(0, 4)} favourite. Originally released ${r.releaseDate.slice(0, 4)}`;
    case "restock":
      return `Back in stock. First released ${r.releaseDate.slice(0, 4)}`;
    case "forthcoming":
      return `Pre-order now. Out ${dmy(r.releaseDate, long)}`;
    case "older":
      return `Still on rotation in the shop — released ${dmy(r.releaseDate, long)}`;
    default:
      return `Released ${dmy(r.releaseDate, long)}`;
  }
}
const recoPrefix = (p: DemoPost) => (p.recommendation === "staff" ? "Staff pick" : p.recommendation === "featured" ? "Featured" : null);

const BLURBS = [
  "Rolling, patient and built for the second half of the night.",
  "Warm pads over a stubborn low end — this one went straight in the bag.",
  "Clipped drums, foggy chords and a bassline you feel before you hear.",
  "Taut and economical, all killer and no filler.",
  "A proper basement record. Ask at the counter for a listen.",
  "Lovely late-night shuffle with a dub on the flip.",
  "Sharp machine funk from a label that rarely misses.",
];
function trackLines(r: DemoRelease, withDur: boolean) {
  return r.tracks.map((t) => `${t.position}. ${t.artists ? `${t.artists.join(" & ")} – ` : ""}${t.title}${t.version ? ` (${t.version})` : ""}${withDur ? ` (${fmtDur(t.durationMs)})` : ""}`);
}
const tags = (r: DemoRelease) => r.genres;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* ---------------- Per-adapter renderers ---------------- */
function rssItem(p: DemoPost, shop: DemoShop, week: string) {
  if (!p.releaseKey) {
    return `<item><guid isPermaLink="false">${shop.slug}-${p.id}</guid><title>${esc(p.unrelatedText!.split(".")[0]!)}</title><link>https://${shop.slug}.demo-shop.invalid/news/${p.id}</link><pubDate>${new Date(p.publishedAt).toUTCString()}</pubDate><description>${esc(`<p>${p.unrelatedText}</p>`)}</description></item>`;
  }
  const r = relByKey.get(p.releaseKey)!;
  const head = `${recoPrefix(p) ? `${recoPrefix(p)}: ` : ""}${artistsFor(r, p).join(" & ")} – ${titleFor(r, p)} [${r.label} ${r.cat}]`;
  const date = dateSentence(r, p);
  const desc = [`<p>${BLURBS[r.seed % BLURBS.length]}</p>`, date ? `<p>${date} · ${fmtLabel[r.format]}</p>` : `<p>${fmtLabel[r.format]} · in the racks now</p>`, `<p>${trackLines(r, !!r.playable).join("<br/>")}</p>`].join("");
  const art = artUrl(r);
  return `<item><guid isPermaLink="false">${shop.slug}-${p.id}</guid><title>${esc(head)}</title><link>https://${shop.slug}.demo-shop.invalid/release/${r.key}</link><pubDate>${new Date(p.publishedAt).toUTCString()}</pubDate>${tags(r).map((t) => `<category>${esc(t)}</category>`).join("")}${art ? `<enclosure url="${art}" type="image/svg+xml" length="0"/>` : ""}<description>${esc(desc)}</description></item>`;
}

function jsonLdProduct(p: DemoPost, shop: DemoShop) {
  if (!p.releaseKey) return null;
  const r = relByKey.get(p.releaseKey)!;
  const date = p.variant === "no_date" ? undefined : p.variant === "month_only" ? r.releaseDate.slice(0, 7) : p.variant === "year_only" ? r.releaseDate.slice(0, 4) : r.category === "new" || r.category === "forthcoming" || r.category === "older" || p.variant === "conflict" ? r.releaseDate : r.releaseDate.slice(0, 4);
  const desc = [BLURBS[(r.seed + 3) % BLURBS.length], r.category === "reissue" || p.variant === "conflict" ? dateSentence(r, p) : null, r.category === "restock" ? "Back in stock." : null, r.category === "forthcoming" ? "Pre-order now." : null].filter(Boolean).join(" ");
  return {
    "@type": "MusicAlbum",
    "@id": `https://${shop.slug}.demo-shop.invalid/release/${r.key}#album`,
    sku: `${shop.slug.toUpperCase()}-${r.key}`,
    url: `https://${shop.slug}.demo-shop.invalid/release/${r.key}`,
    name: titleFor(r, p),
    byArtist: artistsFor(r, p).map((name) => ({ "@type": "MusicGroup", name })),
    recordLabel: { "@type": "Organization", name: r.label },
    catalogNumber: r.cat,
    ...(r.barcode ? { gtin13: r.barcode } : {}),
    ...(date ? { datePublished: date } : {}),
    albumReleaseType: { single: "SingleRelease", ep: "EPRelease", album: "AlbumRelease", remix: "RemixAlbum" }[r.type],
    musicReleaseFormat: fmtLabel[r.format],
    genre: tags(r),
    ...(artUrl(r) ? { image: artUrl(r) } : {}),
    dateModified: p.publishedAt,
    description: desc,
    ...(p.recommendation !== "stock" ? { "cr4tes:recommendation": p.recommendation === "staff" ? "staff_recommendation" : "featured_new_release" } : {}),
    track: {
      "@type": "ItemList",
      numberOfItems: r.tracks.length,
      itemListElement: r.tracks.map((t) => ({
        "@type": "ListItem",
        position: t.position,
        item: {
          "@type": "MusicRecording",
          name: t.version ? `${t.title} (${t.version})` : t.title,
          duration: isoDur(t.durationMs),
          ...(t.isrc ? { isrcCode: t.isrc } : {}),
          ...(t.artists ? { byArtist: t.artists.map((name) => ({ "@type": "MusicGroup", name })) } : {}),
        },
      })),
    },
  };
}

function newsletterBlock(p: DemoPost) {
  if (!p.releaseKey) return p.unrelatedText!;
  const r = relByKey.get(p.releaseKey)!;
  const reco = p.recommendation === "staff" ? "STAFF PICK" : p.recommendation === "featured" ? "FEATURED" : null;
  const date = dateSentence(r, p, true);
  return [reco, `${artistsFor(r, p).join(" & ")} – ${titleFor(r, p)} [${r.label} ${r.cat}]`, `${fmtLabel[r.format]}${date ? ` · ${date}` : ""}`, BLURBS[(r.seed + 1) % BLURBS.length], ...trackLines(r, !!r.playable), `Tags: ${tags(r).join(", ")}`].filter(Boolean).join("\n");
}

function igMedia(p: DemoPost, shop: DemoShop) {
  let caption: string;
  if (!p.releaseKey) caption = p.unrelatedText!;
  else {
    const r = relByKey.get(p.releaseKey)!;
    const date = dateSentence(r, p);
    caption = [`${artistsFor(r, p).join(" & ")} – ${titleFor(r, p)} (${r.label} ${r.cat})`, `${p.recommendation === "staff" ? "Staff pick! " : "Just landed. "}${date ? `${date.replace(/ \d{4}$/, "")}.` : "In the racks now."}`, tags(r).map((t) => `#${t.toLowerCase().replace(/[^a-z0-9]/g, "")}`).join(" ")].join("\n");
  }
  return {
    id: `1789${p.id.slice(1)}${shop.slug.length}`,
    caption,
    media_type: "IMAGE",
    ...(p.releaseKey && artUrl(relByKey.get(p.releaseKey)!) ? { media_url: artUrl(relByKey.get(p.releaseKey)!) } : {}),
    permalink: `https://instagram.demo-social.invalid/p/${shop.slug}${p.id}`,
    timestamp: p.publishedAt.replace(".000Z", "+0000"),
  };
}

function csvRow(p: DemoPost) {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  if (!p.releaseKey) return null;
  const r = relByKey.get(p.releaseKey)!;
  const date = p.variant === "no_date" ? "" : p.variant === "month_only" ? r.releaseDate.slice(0, 7) : p.variant === "year_only" || r.category === "reissue" || r.category === "restock" ? r.releaseDate.slice(0, 4) : r.releaseDate;
  return [artistsFor(r, p).join(" & "), titleFor(r, p), r.label, r.cat, date, fmtLabel[r.format], tags(r).join(";"), r.tracks.map((t) => `${t.position}: ${t.title}${t.version ? ` (${t.version})` : ""}`).join(" | "), p.recommendation === "staff" ? "staff_recommendation" : p.recommendation === "featured" ? "featured_new_release" : "stock_listing", `https://eastbank.demo-shop.invalid/picks/${r.key}`, p.publishedAt].map(q).join(",");
}

/* ---------------- Write per-source weekly snapshots ---------------- */
function weekOf(iso: string): string {
  const d = iso.slice(0, 10);
  for (let i = DEMO_WEEKS.length - 1; i >= 0; i--) if (d >= DEMO_WEEKS[i]!.monday) return DEMO_WEEKS[i]!.id;
  return DEMO_WEEKS[0]!.id;
}

const postsBySourceWeek = new Map<string, DemoPost[]>();
for (const p of world.posts) {
  const shop = shopById.get(p.shopId)!;
  const key = `src_${shop.slug}_${shop.kind}|${weekOf(p.publishedAt)}`;
  postsBySourceWeek.set(key, [...(postsBySourceWeek.get(key) ?? []), p]);
}
// Refetch duplicates: the same RSS item reappears in the next weekly snapshot.
const refetch = new Set(world.refetchDuplicates);

for (const shop of world.shops) {
  const sid = `src_${shop.slug}_${shop.kind}`;
  const dir = path.join(FIX, "sources", sid);
  mkdirSync(dir, { recursive: true });
  DEMO_WEEKS.forEach((w, wi) => {
    let posts = [...(postsBySourceWeek.get(`${sid}|${w.id}`) ?? [])];
    if (shop.kind === "rss" && wi > 0) {
      const prev = (postsBySourceWeek.get(`${sid}|${DEMO_WEEKS[wi - 1]!.id}`) ?? []).filter((p) => refetch.has(p.id));
      posts = [...prev, ...posts];
    }
    posts.sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
    switch (shop.kind) {
      case "rss":
        writeFileSync(path.join(dir, `${w.id}.xml`), `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${esc(shop.name)} — new arrivals (fictional demo)</title><link>https://${shop.slug}.demo-shop.invalid/</link><description>Demonstration feed</description>${posts.map((p) => rssItem(p, shop, w.id)).join("\n")}</channel></rss>\n`);
        break;
      case "website_jsonld": {
        const products = posts.map((p) => jsonLdProduct(p, shop)).filter(Boolean);
        const unrelatedHtml = posts.filter((p) => !p.releaseKey).map((p) => `<aside><p>${esc(p.unrelatedText!)}</p></aside>`).join("");
        writeFileSync(path.join(dir, `${w.id}.html`), `<!doctype html><html><head><title>${esc(shop.name)} — New this week</title><link rel="canonical" href="https://${shop.slug}.demo-shop.invalid/new-this-week"/><script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "ItemList", itemListElement: products.map((item, i) => ({ "@type": "ListItem", position: i + 1, item })) })}</script><script>window.__shouldNeverRun = true;</script></head><body><h1>New this week</h1>${unrelatedHtml}</body></html>\n`);
        break;
      }
      case "newsletter": {
        const date = new Date(`${w.monday}T00:00:00Z`);
        date.setUTCDate(date.getUTCDate() + 4);
        date.setUTCHours(17);
        const body = posts.map(newsletterBlock).join("\n---\n");
        // Newsletter items are observed at the send date.
        writeFileSync(path.join(dir, `${w.id}.eml`), `From: ${shop.name} <news@${shop.slug}.demo-shop.invalid>\nSubject: This week at ${shop.name}\nDate: ${date.toUTCString()}\nMessage-ID: <${w.id}.${shop.slug}@demo-shop.invalid>\n\n${body}\n`);
        break;
      }
      case "instagram_graph":
        writeFileSync(path.join(dir, `${w.id}.json`), JSON.stringify({ _comment: "SIMULATED Instagram Graph API media response for a fictional account (demo fixture, not live data)", data: posts.map((p) => igMedia(p, shop)) }, null, 2));
        break;
      case "csv": {
        const rows = posts.map(csvRow).filter(Boolean);
        writeFileSync(path.join(dir, `${w.id}.csv`), ["artist,title,label,catalogue_number,release_date,format,genres,tracks,recommendation,url,observed_at", ...rows].join("\n") + "\n");
        break;
      }
    }
  });
}
// Failing source snapshots (server error in W48; valid but empty otherwise).
{
  const dir = path.join(FIX, "sources", "src_furnace_website_jsonld");
  mkdirSync(dir, { recursive: true });
  for (const w of DEMO_WEEKS) {
    if (w.id === "2026-W48") writeFileSync(path.join(dir, `${w.id}.status`), "503\n");
    else writeFileSync(path.join(dir, `${w.id}.html`), `<!doctype html><html><head><title>Furnace Lane — web shop</title></head><body><p>Shop pages are being rebuilt.</p></body></html>\n`);
  }
}

/* ---------------- Metadata files ---------------- */
writeFileSync(path.join(FIX, "shops.json"), JSON.stringify(shops, null, 2));
writeFileSync(path.join(FIX, "sources.json"), JSON.stringify(sources, null, 2));
writeFileSync(
  path.join(FIX, "world.json"),
  JSON.stringify(
    {
      _comment: "Fictional demonstration world and labelled benchmark truth. All names, labels and shops are invented.",
      weeks: DEMO_WEEKS,
      releases: world.releases.map((r) => ({ ...r, artwork: artUrl(r), back: r.hasArtwork && r.hasBack ? `/artwork/sleeves/${slug(r)}-back.svg` : null })),
      posts: world.posts,
      refetchDuplicates: world.refetchDuplicates,
      dedupTruth: world.dedupTruth,
    },
    null,
    2,
  ),
);

const counts = world.releases.reduce<Record<string, number>>((m, r) => ((m[r.category] = (m[r.category] ?? 0) + 1), m), {});
console.log(`Generated ${world.shops.length} shops, ${sources.length} sources, ${world.releases.length} releases (${world.releases.reduce((n, r) => n + r.tracks.length, 0)} tracks), ${world.posts.length} posts`);
console.log("Categories:", counts);
console.log(`Playable: ${world.releases.filter((r) => r.playable).length}, missing artwork: ${world.releases.filter((r) => !r.hasArtwork).length}`);

/**
 * Fictional CR4TES demonstration world.
 *
 * Builds fictional shops, labels, artists and releases, then writes each
 * shop's *raw* source fixtures in the format its adapter consumes (RSS XML,
 * JSON-LD web pages, newsletter EML text, simulated Instagram Graph API
 * JSON, CSV). The real ingestion adapters + pipeline then process these
 * fixtures — demo data is produced by the same code path as live data.
 *
 * Everything here is fictional. Domains use the reserved `.invalid` TLD.
 */
import { Rng } from "./prng";
import { SLEEVE_STYLES, type SleeveStyle } from "./artwork";

export const DEMO_WEEKS = [
  { id: "2026-W47", monday: "2026-11-16" },
  { id: "2026-W48", monday: "2026-11-23" },
  { id: "2026-W49", monday: "2026-11-30" },
] as const;

export type SourceKind = "rss" | "website_jsonld" | "newsletter" | "instagram_graph" | "csv";

export interface DemoShop {
  id: string;
  name: string;
  town: string;
  region: string;
  slug: string;
  independence: string;
  specialisms: string[];
  kind: SourceKind;
  blurb: string;
  handle: string;
}

export const SHOPS: DemoShop[] = [
  { id: "shop_brackwater", name: "Brackwater Vinyl", town: "Bristol", region: "South West", slug: "brackwater", independence: "independent", specialisms: ["dub-techno", "dubstep", "jungle"], kind: "rss", blurb: "Harbourside basement shop, heavy on sound-system pressings.", handle: "brackwater.vinyl" },
  { id: "shop_kilnstreet", name: "Kiln Street Records", town: "Manchester", region: "North West", slug: "kilnstreet", independence: "independent", specialisms: ["house", "disco", "club-edits"], kind: "rss", blurb: "Northern Quarter house and disco specialists.", handle: "kilnstreetrecords" },
  { id: "shop_sublevel", name: "Sublevel Records", town: "Leeds", region: "Yorkshire and the Humber", slug: "sublevel", independence: "independent", specialisms: ["techno", "electro", "bassline"], kind: "rss", blurb: "Techno, electro and Yorkshire bassline.", handle: "sublevel.leeds" },
  { id: "shop_saltings", name: "Saltings Vinyl", town: "Norwich", region: "East of England", slug: "saltings", independence: "independent", specialisms: ["ambient", "leftfield", "balearic"], kind: "rss", blurb: "Leftfield, ambient and coastal Balearica.", handle: "saltingsvinyl" },
  { id: "shop_pellferrow", name: "Pell & Ferrow", town: "London", region: "London", slug: "pellferrow", independence: "independent", specialisms: ["deep-house", "uk-garage", "minimal"], kind: "website_jsonld", blurb: "East London counter for deep house and garage.", handle: "pellandferrow" },
  { id: "shop_northlight", name: "Northlight Disc Exchange", town: "Glasgow", region: "Scotland", slug: "northlight", independence: "independent", specialisms: ["techno", "acid-house", "electro"], kind: "website_jsonld", blurb: "Glasgow techno and acid since forever.", handle: "northlight.discs" },
  { id: "shop_tidemark", name: "Tidemark Audio Goods", town: "Brighton", region: "South East", slug: "tidemark", independence: "independent", specialisms: ["breakbeat", "drum-and-bass", "nu-disco"], kind: "website_jsonld", blurb: "Breaks, drum & bass and seafront disco.", handle: "tidemark.audio" },
  { id: "shop_quartertone", name: "Quarter Tone", town: "Birmingham", region: "West Midlands", slug: "quartertone", independence: "group:Ridgeway Music Group", specialisms: ["techno", "house"], kind: "website_jsonld", blurb: "Part of the (fictional) Ridgeway Music Group.", handle: "quartertone.brum" },
  { id: "shop_ashgrove", name: "Ashgrove Wax", town: "Cardiff", region: "Wales", slug: "ashgrove", independence: "independent", specialisms: ["house", "uk-funky", "2-step"], kind: "newsletter", blurb: "Cardiff arcade shop with a weekly email.", handle: "ashgrovewax" },
  { id: "shop_millrace", name: "Mill Race Music", town: "Nottingham", region: "East Midlands", slug: "millrace", independence: "group:Ridgeway Music Group", specialisms: ["house", "techno", "disco"], kind: "newsletter", blurb: "Part of the (fictional) Ridgeway Music Group.", handle: "millracemusic" },
  { id: "shop_lagan", name: "Lagan Signal", town: "Belfast", region: "Northern Ireland", slug: "lagan", independence: "independent", specialisms: ["techno", "electro", "idm"], kind: "instagram_graph", blurb: "Belfast electronics, posts drops on socials.", handle: "lagan.signal" },
  { id: "shop_furnace", name: "Furnace Lane Discs", town: "Sheffield", region: "Yorkshire and the Humber", slug: "furnace", independence: "independent", specialisms: ["bassline", "electro", "hardcore"], kind: "instagram_graph", blurb: "Steel City bleeps, bass and breakbeat.", handle: "furnacelane" },
  { id: "shop_eastbank", name: "Eastbank Record Co-op", town: "Newcastle", region: "North East", slug: "eastbank", independence: "independent", specialisms: ["disco", "boogie", "italo-disco"], kind: "csv", blurb: "Member-run co-op; submits picks by spreadsheet.", handle: "eastbank.coop" },
];

const LABEL_NAMES = [
  "Paraffin Audio", "Low Ceiling", "Marlpit", "Telemetry Sound", "Field Theory Records", "Cul-de-sac Dubs",
  "Overpass Tapes", "Glasshouse Loops", "Saltmarsh Editions", "Pressure Valve", "Ninefold", "Velour Static",
  "Copper Seam", "Ladder Theory", "Tarmac Bloom", "Antler Tone", "Wren Dub", "Lumen Index", "Quiet Engine",
  "Hollow Cast", "Fathom Lines", "Brutal Kindness", "Kestrel Works", "Orrery Records",
];

const FIRST = ["Mara", "Tallis", "Kofi", "Iona", "Remi", "Saskia", "Dev", "Ottilie", "Bram", "Nadia", "Cass", "Joaquin", "Ffion", "Lenny", "Aiko", "Tomasz", "Priya", "Ewan", "Juno", "Ade", "Rosalind", "Marek", "Yusuf", "Hester"];
const LAST = ["Velt", "Crane", "Arden", "Moorhouse", "Okafor", "Lindqvist", "Halloran", "Bexley", "Szabo", "Quill", "Rennick", "Achterberg", "Mabry", "Thorne", "Ishida", "Carrow", "Vance", "Gethin"];
const ALIASES = ["Ossory", "Lowlight Unit", "Particle Choir", "Damp Season", "Kerbcrawl", "Shoal", "Vantablack Choir", "Stray Voltage", "Pylon Kids", "Mirrorball Clinic", "Tin Sun", "Rook & Cormorant", "Slow Furnace", "Analogue Weather", "Sodium Haze", "Night Ferry", "Dial Tone Dancers", "Grey Area Club", "Hinterland FM", "Basement Theory", "Cold Front", "Soft Collision"];

const TITLE_A = ["Tidal", "Concrete", "Hollow", "Sodium", "Amber", "Lateral", "Ninth", "Velvet", "Static", "Paper", "Iron", "Low", "Glass", "Northern", "Quiet", "Sunken", "Copper", "Night", "Dust", "Slow", "Inner", "Distant", "Rotary", "Hidden", "Signal"];
const TITLE_B = ["Pressure", "Motion", "Garden", "Frequency", "Corridor", "Engine", "Season", "Weather", "Lantern", "Current", "Reflex", "Archive", "Harbour", "Circuit", "Ritual", "Theory", "Mirror", "Orbit", "Platform", "Transit", "Fields", "Tremor", "Choir", "Arcade", "Junction"];
const TRACK_WORDS = ["Undertow", "Fog Lamp", "Mains Hum", "Back Room", "Late Bus", "Cut Glass", "Pale Blue", "Ribbon", "Shiver", "Steam", "Tarmac", "Hinge", "Halogen", "Lockjaw", "Driftwood", "Coolant", "Grit", "Flicker", "Overhang", "Vapour", "Daybreak", "Stairwell", "Cobalt", "Fathom", "Kiln", "Marsh Light", "Spokes", "Turnstile", "Neon Rain", "Bellows", "Static Bloom", "Cinder", "Weir", "Lamplight", "Spindle", "Gantry", "Moth", "Tuning Fork", "Quarry", "Low Tide"];

export type ReleaseCategory =
  | "new"
  | "forthcoming"
  | "reissue"
  | "restock"
  | "older"
  | "ambiguous_nodate"
  | "ambiguous_month"
  | "ambiguous_conflict"
  | "ambiguous_year";

export interface DemoTrack {
  position: string;
  title: string;
  version: string | null;
  artists: string[] | null;
  durationMs: number;
  isrc: string | null;
}

export interface DemoRelease {
  key: string;
  artists: string[];
  title: string;
  label: string;
  cat: string;
  barcode: string | null;
  releaseDate: string; // truth
  type: "single" | "ep" | "album" | "remix";
  format: "12in" | "2x12in" | "7in" | "10in";
  genres: string[]; // genre display names used as tags
  tracks: DemoTrack[];
  category: ReleaseCategory;
  weekIndex: number; // week the release is mainly recommended in
  style: SleeveStyle;
  seed: number;
  hasArtwork: boolean;
  hasBack: boolean;
  playable: { style: string; bpm: number } | null;
}

export interface DemoPost {
  id: string;
  shopId: string;
  releaseKey: string | null; // null for unrelated
  publishedAt: string; // ISO UTC
  recommendation: "stock" | "featured" | "staff";
  variant: "standard" | "alt_title" | "no_tracks" | "no_date" | "month_only" | "conflict" | "year_only" | "unrelated";
  unrelatedText?: string;
  /** Labelled truth for benchmarks. */
  expectRelevant: boolean;
  expectClass: string;
}

const PLAYABLE_STYLES: Array<{ style: string; bpm: number; genres: string[] }> = [
  { style: "deep-house", bpm: 122, genres: ["Deep House", "House"] },
  { style: "techno", bpm: 132, genres: ["Hypnotic Techno", "Techno"] },
  { style: "dub-techno", bpm: 118, genres: ["Dub Techno"] },
  { style: "uk-garage", bpm: 132, genres: ["2-Step", "UK Garage"] },
  { style: "drum-and-bass", bpm: 172, genres: ["Drum and Bass", "Jungle"] },
  { style: "electro", bpm: 128, genres: ["Detroit Electro", "Electro"] },
  { style: "breakbeat", bpm: 134, genres: ["Breakbeat"] },
  { style: "nu-disco", bpm: 118, genres: ["Nu-Disco", "Disco"] },
  { style: "ambient", bpm: 90, genres: ["Ambient", "Downtempo"] },
  { style: "acid-house", bpm: 126, genres: ["Acid House"] },
  { style: "minimal", bpm: 125, genres: ["Minimal"] },
  { style: "dubstep", bpm: 140, genres: ["Dubstep"] },
];

const GENRE_POOL = [
  ["Deep House"], ["Tech House"], ["Acid House"], ["Garage House"], ["Progressive House"],
  ["Detroit Techno"], ["Dub Techno"], ["Minimal"], ["Hypnotic Techno"], ["Hard Techno"],
  ["UK Garage"], ["2-Step"], ["Bassline"], ["UK Funky"], ["Dubstep"],
  ["Breakbeat"], ["Jungle"], ["Drum and Bass"], ["Hardcore"],
  ["Detroit Electro"], ["Electro Breaks"], ["IDM"],
  ["Disco"], ["Nu-Disco"], ["Boogie"], ["Italo Disco"], ["Club Edits"],
  ["Ambient"], ["Leftfield"], ["Downtempo"], ["Balearic"],
  ["House"], ["Techno"], ["Electro"],
];

function addDays(date: string, delta: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + delta));
  return t.toISOString().slice(0, 10);
}

function catPrefix(label: string): string {
  const words = label.replace(/[^A-Za-z ]/g, "").split(" ").filter(Boolean);
  const p = words.length >= 2 ? words.map((w) => w[0]).join("") : label.slice(0, 3);
  return p.toUpperCase().slice(0, 4);
}

export interface DemoWorld {
  shops: DemoShop[];
  releases: DemoRelease[];
  posts: DemoPost[];
  /** Same-shop repeated fetch duplicates (post ids repeated in a later snapshot). */
  refetchDuplicates: string[];
  dedupTruth: Array<{ description: string; postIds: string[]; sameRelease: boolean }>;
}

export function buildWorld(seed = 4049): DemoWorld {
  const r = new Rng(seed);
  const artistNames: string[] = [];
  const usedArtist = new Set<string>();
  while (artistNames.length < 72) {
    const a = r.chance(0.35) ? r.pick(ALIASES) : `${r.pick(FIRST)} ${r.pick(LAST)}`;
    if (!usedArtist.has(a)) {
      usedArtist.add(a);
      artistNames.push(a);
    }
  }
  const usedTitles = new Set<string>();
  const newTitle = () => {
    for (;;) {
      const t = `${r.pick(TITLE_A)} ${r.pick(TITLE_B)}`;
      if (!usedTitles.has(t)) {
        usedTitles.add(t);
        return t;
      }
    }
  };
  const catCounters = new Map<string, number>();
  let isrcCounter = 1;
  let styleIdx = 0;

  const releases: DemoRelease[] = [];
  const makeRelease = (category: ReleaseCategory, weekIndex: number, playable: (typeof PLAYABLE_STYLES)[number] | null): DemoRelease => {
    const label = r.pick(LABEL_NAMES);
    const n = (catCounters.get(label) ?? r.int(1, 30)) + 1;
    catCounters.set(label, n);
    const cat = `${catPrefix(label)}${String(n).padStart(3, "0")}`;
    const nArtists = r.chance(0.15) ? 2 : 1;
    const artists = r.sample(artistNames, nArtists);
    const type: DemoRelease["type"] = playable ? r.pick(["ep", "ep", "single"] as const) : r.pick(["ep", "ep", "ep", "single", "single", "album", "remix"] as const);
    const title = newTitle() + (type === "ep" && r.chance(0.5) ? " EP" : type === "remix" ? " (Remixes)" : "");
    const monday = DEMO_WEEKS[weekIndex]!.monday;
    let releaseDate: string;
    switch (category) {
      case "new":
        releaseDate = addDays(monday, -r.int(0, 20));
        break;
      case "forthcoming":
        releaseDate = addDays(monday, r.int(10, 30));
        break;
      case "older":
        releaseDate = addDays(monday, -r.int(60, 200));
        break;
      case "reissue":
      case "restock":
        releaseDate = `${r.int(1991, 2016)}-${String(r.int(1, 12)).padStart(2, "0")}-${String(r.int(1, 28)).padStart(2, "0")}`;
        break;
      default:
        releaseDate = addDays(monday, -r.int(2, 18));
    }
    const nTracks = type === "single" ? 2 : type === "album" ? 8 : type === "remix" ? r.int(3, 4) : r.int(3, 4);
    const positions =
      nTracks === 2 ? ["A1", "B1"] : nTracks === 3 ? ["A1", "B1", "B2"] : nTracks === 4 ? ["A1", "A2", "B1", "B2"] : ["A1", "A2", "B1", "B2", "C1", "C2", "D1", "D2"];
    const baseTrackTitles = r.sample(TRACK_WORDS, nTracks);
    const tracks: DemoTrack[] = positions.map((position, i) => {
      let t = baseTrackTitles[i]!;
      let version: string | null = null;
      let tArtists: string[] | null = null;
      if (type === "remix") {
        t = baseTrackTitles[0]!;
        const remixer = r.pick(artistNames);
        version = i === 0 ? null : `${remixer} Remix`;
        if (i > 0) tArtists = [...artists];
      } else if (i === nTracks - 1 && nTracks >= 3 && r.chance(0.35)) {
        // Dub version of the lead track — a materially different recording.
        t = baseTrackTitles[0]!;
        version = r.pick(["Dub", "Dub Mix", "Extended Mix", "Beats"]);
      }
      return {
        position,
        title: t,
        version,
        artists: tArtists,
        durationMs: r.int(240, 470) * 1000,
        isrc: r.chance(0.45) ? `XXC4T26${String(isrcCounter++).padStart(5, "0")}` : null,
      };
    });
    let genres = r.pick(GENRE_POOL);
    if (r.chance(0.3)) genres = [...genres, r.pick(GENRE_POOL)[0]!];
    if (playable) {
      genres = playable.genres;
      // Playable lead track: duration equals the genuine generated audio length.
      tracks[0]!.durationMs = (96 + (styleIdx % 5) * 9) * 1000;
    }
    const style = SLEEVE_STYLES[(releases.length * 5 + r.int(0, 3)) % SLEEVE_STYLES.length]!;
    const rel: DemoRelease = {
      key: `r${String(releases.length + 1).padStart(3, "0")}`,
      artists,
      title,
      label,
      cat,
      barcode: r.chance(0.3) ? `50${String(r.int(10000000000, 99999999999))}` : null,
      releaseDate,
      type,
      format: type === "album" ? "2x12in" : type === "single" && r.chance(0.3) ? "7in" : r.chance(0.08) ? "10in" : "12in",
      genres,
      tracks,
      category,
      weekIndex,
      style,
      seed: releases.length + 1,
      hasArtwork: true,
      hasBack: r.chance(0.45),
      playable: playable ? { style: playable.style, bpm: playable.bpm } : null,
    };
    if (playable) styleIdx++;
    releases.push(rel);
    return rel;
  };

  // --- Release plan -------------------------------------------------
  const plan: Array<{ week: number; cat: ReleaseCategory; count: number }> = [];
  const perWeekNew = [26, 28, 30];
  for (let w = 0; w < 3; w++) {
    plan.push({ week: w, cat: "new", count: perWeekNew[w]! });
    plan.push({ week: w, cat: "forthcoming", count: 1 });
    plan.push({ week: w, cat: "reissue", count: 2 });
    plan.push({ week: w, cat: "restock", count: 2 });
    plan.push({ week: w, cat: "older", count: 1 });
  }
  plan.push({ week: 0, cat: "ambiguous_nodate", count: 2 });
  plan.push({ week: 1, cat: "ambiguous_month", count: 2 });
  plan.push({ week: 1, cat: "ambiguous_conflict", count: 2 });
  plan.push({ week: 2, cat: "ambiguous_year", count: 2 });
  plan.push({ week: 2, cat: "ambiguous_nodate", count: 2 });

  // 12 playable releases: 8 in the current week, 2 in each prior week.
  const playableQueue: Array<{ week: number; s: (typeof PLAYABLE_STYLES)[number] }> = PLAYABLE_STYLES.map((s, i) => ({ week: i < 2 ? 0 : i < 4 ? 1 : 2, s }));

  for (const p of plan) {
    for (let i = 0; i < p.count; i++) {
      let play: (typeof PLAYABLE_STYLES)[number] | null = null;
      if (p.cat === "new") {
        const idx = playableQueue.findIndex((q) => q.week === p.week);
        if (idx >= 0 && i % 3 === 0) play = playableQueue.splice(idx, 1)[0]!.s;
      }
      makeRelease(p.cat, p.week, play);
    }
  }
  // Missing-artwork cases (generic sleeve fallback).
  releases.filter((x) => x.category === "new" && !x.playable).filter((_, i) => i % 13 === 5).slice(0, 6).forEach((x) => (x.hasArtwork = false));

  // --- Posts ---------------------------------------------------------
  const posts: DemoPost[] = [];
  let postN = 0;
  const shopsByWeight = SHOPS;
  const timeIn = (week: number, dayMin = 0, dayMax = 6) => {
    const monday = DEMO_WEEKS[week]!.monday;
    const day = addDays(monday, r.int(dayMin, dayMax));
    // 08:00–21:00 UTC (always inside the London day for these dates)
    return `${day}T${String(r.int(8, 20)).padStart(2, "0")}:${String(r.int(0, 59)).padStart(2, "0")}:00.000Z`;
  };
  const addPost = (p: Omit<DemoPost, "id">) => {
    const post = { ...p, id: `p${String(++postN).padStart(4, "0")}` };
    posts.push(post);
    return post;
  };
  const expectFor = (c: ReleaseCategory) =>
    c === "new" ? "eligible" : c === "forthcoming" ? "forthcoming" : c === "reissue" ? "reissue_or_repress" : c === "restock" ? "restock" : c === "older" ? "older_recommendation" : "uncertain";

  for (const rel of releases) {
    const weights = rel.playable ? r.int(3, 5) : rel.category === "new" ? (r.chance(0.18) ? 1 : r.chance(0.5) ? 2 : r.int(3, 5)) : 1;
    const shops = r.sample(shopsByWeight, weights);
    shops.forEach((shop, i) => {
      const variant: DemoPost["variant"] =
        rel.category === "ambiguous_nodate" ? "no_date"
        : rel.category === "ambiguous_month" ? "month_only"
        : rel.category === "ambiguous_conflict" ? "conflict"
        : rel.category === "ambiguous_year" ? "year_only"
        : i > 0 && r.chance(0.25) ? "alt_title"
        : "standard";
      // Releases from the first days after a release date may be observed 0-6 days into the week.
      const publishedAt = timeIn(rel.weekIndex, 0, 6);
      const recommendation = rel.playable && i === 0 ? "staff" : r.pick(["stock", "stock", "featured", "staff"] as const);
      addPost({ shopId: shop.id, releaseKey: rel.key, publishedAt, recommendation, variant, expectRelevant: true, expectClass: expectFor(rel.category) });
    });
  }

  // A W47 release recommended again in W48 (must not be republished).
  const carry = releases.filter((x) => x.category === "new" && x.weekIndex === 0).slice(0, 3);
  for (const c of carry) addPost({ shopId: r.pick(SHOPS).id, releaseKey: c.key, publishedAt: timeIn(1), recommendation: "featured", variant: "standard", expectRelevant: true, expectClass: "eligible" });

  // Unrelated promotional posts.
  const unrelated = [
    "Shop update: new tote bags and slipmat sale this weekend only.",
    "Opening hours over the holidays — closed for stocktake on Tuesday.",
    "Gig tickets for Friday's warehouse night are on the counter.",
    "Gift card season is here. Treat a digger you love.",
    "We've restocked record bags and replacement stylus tips.",
    "T-shirt reprint in black and bone — sizes S to XXL.",
  ];
  unrelated.forEach((t, i) => addPost({ shopId: SHOPS[(i * 5) % SHOPS.length]!.id, releaseKey: null, publishedAt: timeIn(i % 3), recommendation: "stock", variant: "unrelated", unrelatedText: t, expectRelevant: false, expectClass: "unrelated" }));

  // Same-shop refetch duplicates: RSS items reappearing in the next snapshot.
  const refetchDuplicates = posts.filter((p) => SHOPS.find((s) => s.id === p.shopId)?.kind === "rss" && p.releaseKey).slice(0, 10).map((p) => p.id);

  const dedupTruth: DemoWorld["dedupTruth"] = [];
  const byRelease = new Map<string, DemoPost[]>();
  for (const p of posts) if (p.releaseKey) byRelease.set(p.releaseKey, [...(byRelease.get(p.releaseKey) ?? []), p]);
  for (const [key, ps] of byRelease) {
    if (ps.length > 1) dedupTruth.push({ description: `${key}: ${ps.length} posts for one release`, postIds: ps.map((p) => p.id), sameRelease: true });
  }

  return { shops: SHOPS, releases, posts, refetchDuplicates, dedupTruth };
}

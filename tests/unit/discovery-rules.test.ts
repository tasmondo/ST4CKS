import { extractRelease, parseReleaseDate, parseDuration, parseFormat, parseTrackLines, type ExtractedRelease } from "@/features/metadata/extract";
import { classifyRelease } from "@/features/metadata/classify";
import { scoreRelease, recencyPoints, consensusPoints, independentShopUnits, genrePoints, compareRanked, PUBLICATION_THRESHOLD, type ScoringInput } from "@/features/ranking/score";
import { CatalogueBuilder } from "@/features/metadata/catalogue";
import { matchGenres } from "@/features/metadata/genres";
import { normaliseVersion, splitVersion, normaliseCatalogueNumber, stableId } from "@/features/metadata/normalise";
import type { NormalisedSourceItem } from "@/types/domain";

const item = (title: string, text = "", structured: Record<string, unknown> | null = null): NormalisedSourceItem => ({
  sourceId: "src", shopId: "shop", externalIdentifier: "x", canonicalUrl: null, publishedAt: "2026-12-01T10:00:00.000Z", retrievedAt: "2026-12-01T11:00:00.000Z", title, text, structured, imageUrls: [], contentHash: "h",
});
const ex = (over: Partial<ExtractedRelease> = {}): ExtractedRelease => ({
  artists: ["A"], title: "T", label: "L", catalogueNumber: "L001", barcode: null, releaseDate: "2026-11-25", releaseDatePrecision: "day", releaseType: "ep", format: "12in", edition: null,
  genres: ["techno"], genreVia: "exact", tracks: [], artworkUrl: null, recommendationType: "stock_listing", signals: { reissue: false, restock: false, forthcoming: false, newRelease: true }, method: "rules", suppliedFields: [], confidence: 0.8, ...over,
});

describe("parsing helpers", () => {
  it("parses dates at the right precision", () => {
    // A release-date cue is required so post timestamps are never mistaken for release dates.
    expect(parseReleaseDate("Release date: 2026-11-27", 2026)).toMatchObject({ date: "2026-11-27", precision: "day" });
    expect(parseReleaseDate("Released 27 Nov 2026", 2026)).toMatchObject({ date: "2026-11-27", precision: "day" });
    expect(parseReleaseDate("Out 3rd Dec", 2026)).toMatchObject({ date: "2026-12-03", precision: "day" });
    expect(parseReleaseDate("Released November 2026", 2026)).toMatchObject({ date: "2026-11-01", precision: "month" });
    expect(parseReleaseDate("Originally released 1994", 2026)).toMatchObject({ precision: "year" });
    expect(parseReleaseDate("Posted 2026-11-27, in the shop soon", 2026)).toMatchObject({ precision: "unknown" });
  });
  it("parses durations, formats and tracklists", () => {
    expect(parseDuration("6:05")).toBe(365000);
    expect(parseDuration("PT6M5S")).toBe(365000);
    expect(parseFormat('2x12" vinyl')).toBe("2x12in");
    expect(parseFormat('7" single')).toBe("7in");
    const t = parseTrackLines("A1. Pale Blue (Dub Mix) 6:05\nB1. Driftwood");
    expect(t.map((x) => x.position)).toEqual(["A1", "B1"]);
    expect(t[0]).toMatchObject({ title: "Pale Blue", version: "Dub Mix", durationMs: 365000 });
  });
  it("normalises versions and catalogue numbers", () => {
    expect(normaliseVersion("Original Mix")).toBe("");
    expect(normaliseVersion("Dub")).toBe("dub");
    expect(splitVersion("Track (Extended Mix)")).toEqual({ title: "Track", version: "Extended Mix" });
    expect(splitVersion("Orbit Dub")).toEqual({ title: "Orbit Dub", version: null });
    expect(normaliseCatalogueNumber("lc-029")).toBe("LC029");
    expect(stableId("rel", "a")).toBe(stableId("rel", "a"));
  });
  it("matches genres by canonical name, alias and hashtag", () => {
    expect(matchGenres("Deep house roller").map((g) => g.genreId)).toContain("deep-house");
    expect(matchGenres("#ukgarage heater").length).toBeGreaterThan(0);
    expect(matchGenres("A lovely folk record")).toEqual([]);
  });
});

describe("extraction", () => {
  it("extracts a headline post", () => {
    const r = extractRelease(item("New in: Marek Bexley – Sunken Garden EP [Low Ceiling LC029]", "Released 8 Nov 2026 · 12\"\nA1. Tarmac\nTags: Deep House"));
    expect(r.ok).toBe(true);
    expect(r.release).toMatchObject({ artists: ["Marek Bexley"], title: "Sunken Garden EP", label: "Low Ceiling", catalogueNumber: "LC029", releaseDate: "2026-11-08", format: "12in" });
  });
  it("prefers structured JSON-LD data", () => {
    const r = extractRelease(item("x", "", { "@type": "MusicAlbum", name: "Quiet Engine", byArtist: { name: "Halden Ward" }, recordLabel: { name: "Pale Room" }, catalogNumber: "PR7", datePublished: "2026-11-30", genre: "Dub Techno" }));
    expect(r.release).toMatchObject({ title: "Quiet Engine", artists: ["Halden Ward"], method: "structured" });
  });
  it("flags unrelated content as irrelevant", () => {
    const r = extractRelease(item("Shop closed Monday for stocktake", "We'll be back Tuesday, see you then."));
    expect(r.relevant).toBe(false);
  });
});

describe("classification", () => {
  const obs = { observedDate: "2026-12-01" };
  it.each([
    [ex(), "new_ep_or_album"],
    [ex({ releaseType: "single" }), "new_single_or_remix"],
    [ex({ releaseDate: "2026-12-12", signals: { reissue: false, restock: false, forthcoming: true, newRelease: false } }), "forthcoming"],
    [ex({ signals: { reissue: true, restock: false, forthcoming: false, newRelease: false } }), "reissue_or_repress"],
    [ex({ releaseDate: "2026-06-01", signals: { reissue: false, restock: true, forthcoming: false, newRelease: false } }), "restock"],
    [ex({ releaseDate: "2026-09-01" }), "older_recommendation"],
    [ex({ releaseDate: null, releaseDatePrecision: "unknown" }), "uncertain"],
    [ex({ releaseDate: "2026-11-01", releaseDatePrecision: "month" }), "uncertain"],
    [ex({ signals: { reissue: true, restock: false, forthcoming: false, newRelease: true } }), "uncertain"],
    [ex({ releaseDate: "2026-11-20", signals: { reissue: false, restock: true, forthcoming: false, newRelease: false } }), "new_ep_or_album"],
  ])("%#", (r, expected) => {
    expect(classifyRelease(r as ExtractedRelease, obs).classification).toBe(expected);
  });
});

describe("Release Discovery Score", () => {
  const base: ScoringInput = {
    releaseId: "r", releaseDate: "2026-12-01", releaseDatePrecision: "day", referenceDate: "2026-12-06", classification: "new_ep_or_album",
    evidence: [{ shopId: "s1", recommendationType: "staff_recommendation", observedAt: "2026-12-02T10:00:00Z" }], shopIndependence: new Map([["s1", "independent"]]),
    genreIds: ["deep-house"], genreVia: "exact", metadata: { artist: "verified", title: "verified", releaseDate: "verified", label: "verified", tracks: "verified" },
    previouslyPublished: false, unresolvedConflict: false, evidencePermitted: true,
  };
  it("weights sum to 100 and components follow the documented tables", () => {
    expect(recencyPoints(0)).toBe(30);
    expect(recencyPoints(10)).toBe(22);
    expect(recencyPoints(28)).toBe(12);
    expect(recencyPoints(29)).toBeNull();
    expect([0, 1, 2, 3, 4, 9].map(consensusPoints)).toEqual([0, 8, 16, 22, 25, 25]);
    const full = scoreRelease({ ...base, evidence: ["s1", "s2", "s3", "s4"].map((s) => ({ shopId: s, recommendationType: "staff_recommendation" as const, observedAt: "2026-12-02T00:00:00Z" })) });
    expect(full.total).toBe(100);
    expect(PUBLICATION_THRESHOLD).toBe(55);
  });
  it("group-owned shops count once; repeat posts count once", () => {
    const ind = new Map([["a", "group:ridgeway"], ["b", "group:ridgeway"], ["c", "independent"]]);
    expect(independentShopUnits(["a", "b", "c", "c"], ind)).toBe(2);
  });
  it("genre points follow the rule table", () => {
    expect(genrePoints(["deep-house"], "exact")).toBe(15);
    expect(genrePoints(["deep-house"], "alias")).toBe(12);
    expect(genrePoints([], "none")).toBe(0);
  });
  it("ineligible classifications never publish, whatever the score", () => {
    const s = scoreRelease({ ...base, classification: "reissue_or_repress" });
    expect(s.eligible).toBe(false);
    expect(s.reasons.join()).toMatch(/reissue/);
  });
  it("below-threshold releases are excluded with a reason", () => {
    const s = scoreRelease({ ...base, releaseDate: "2026-11-10", evidence: [{ shopId: "s1", recommendationType: "stock_listing", observedAt: "2026-12-02T00:00:00Z" }], metadata: { artist: "single", title: "single", releaseDate: "single", label: "missing", tracks: "missing" } });
    expect(s.total).toBeLessThan(55);
    expect(s.eligible).toBe(false);
    expect(s.reasons.join()).toMatch(/below threshold/);
  });
  it("tie-break order is deterministic", () => {
    const mk = (id: string, total: number, cons: number, date: string, obs: string) => ({ releaseId: id, total, components: { recency: 0, consensus: cons, editorial: 0, genre: 0, metadata: 0 }, releaseDate: date, firstObservedAt: obs });
    const items = [mk("b", 80, 16, "2026-12-01", "2026-12-02"), mk("a", 80, 16, "2026-12-01", "2026-12-02"), mk("c", 80, 22, "2026-11-01", "2026-12-03"), mk("d", 90, 8, "2026-11-01", "2026-12-03")];
    expect([...items].sort(compareRanked).map((x) => x.releaseId)).toEqual(["d", "c", "a", "b"]);
  });
});

describe("catalogue deduplication", () => {
  it("merges by barcode, then label+catalogue number, but keeps editions separate", () => {
    const c = new CatalogueBuilder("demo");
    const a = c.upsert(ex({ barcode: "5037949606853", title: "Sunken Garden EP" }), "s1");
    const b = c.upsert(ex({ barcode: "5037949606853", title: "Sunken Garden" }), "s2");
    expect(b.releaseId).toBe(a.releaseId);
    const d = c.upsert(ex({ catalogueNumber: "L-001" }), "s3");
    const e = c.upsert(ex({ catalogueNumber: "l001", title: "T (Repress)" }), "s4");
    expect(e.releaseId).toBe(d.releaseId);
    const f = c.upsert(ex({ catalogueNumber: null, label: null, edition: "Clear vinyl" }), "s5");
    const g = c.upsert(ex({ catalogueNumber: null, label: null, edition: null }), "s6");
    expect(f.releaseId).not.toBe(g.releaseId);
  });
  it("never merges different versions of a recording", () => {
    const c = new CatalogueBuilder("demo");
    c.upsert(ex({ title: "Remixes", catalogueNumber: "RX1", tracks: [{ position: "A1", side: "A", title: "Ribbon", version: null, artists: null, durationMs: 300000, isrc: null }, { position: "B1", side: "B", title: "Ribbon", version: "Dub", artists: null, durationMs: 300000, isrc: null }] }), "s1");
    const recs = [...c.recordings.values()];
    expect(recs).toHaveLength(2);
    expect(new Set(recs.map((r) => normaliseVersion(r.version)))).toEqual(new Set(["", "dub"]));
  });
});

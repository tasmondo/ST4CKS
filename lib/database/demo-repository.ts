import "server-only";
import type { ArchiveEntry, CrateView, ReleaseView, ShopRef, TrackView, WeekView } from "@/types/view";
import type { CatalogRepository } from "./repository";
import { loadDemoCatalog, type DemoCatalog } from "./demo-catalog";

interface Indexes {
  artists: Map<string, string>;
  labels: Map<string, DemoCatalog["labels"][number]>;
  recordings: Map<string, DemoCatalog["recordings"][number]>;
  tracksByRelease: Map<string, DemoCatalog["tracks"]>;
  evidenceByRelease: Map<string, DemoCatalog["evidence"]>;
  shops: Map<string, DemoCatalog["shops"][number]>;
  sources: Map<string, DemoCatalog["sources"][number]>;
  genres: Map<string, string>;
  releases: Map<string, DemoCatalog["releases"][number]>;
  crateItemByRelease: Map<string, { weekId: string; rank: number; score: number; components: Record<string, number> }>;
}

let idx: Indexes | null = null;

function indexes(c: DemoCatalog): Indexes {
  if (idx) return idx;
  const tracksByRelease = new Map<string, DemoCatalog["tracks"]>();
  for (const t of c.tracks) tracksByRelease.set(t.releaseId, [...(tracksByRelease.get(t.releaseId) ?? []), t]);
  for (const list of tracksByRelease.values()) list.sort((a, b) => a.disc - b.disc || a.position.localeCompare(b.position, "en", { numeric: true }));
  const evidenceByRelease = new Map<string, DemoCatalog["evidence"]>();
  for (const e of c.evidence) evidenceByRelease.set(e.releaseId, [...(evidenceByRelease.get(e.releaseId) ?? []), e]);
  const crateItemByRelease = new Map<string, { weekId: string; rank: number; score: number; components: Record<string, number> }>();
  for (const crate of c.crates) for (const it of crate.items) crateItemByRelease.set(it.releaseId, { weekId: crate.weekId, rank: it.displayRank, score: it.score, components: { ...it.components } });
  idx = {
    artists: new Map(c.artists.map((a) => [a.id, a.displayName])),
    labels: new Map(c.labels.map((l) => [l.id, l])),
    recordings: new Map(c.recordings.map((r) => [r.id, r])),
    tracksByRelease,
    evidenceByRelease,
    shops: new Map(c.shops.map((s) => [s.id, s])),
    sources: new Map(c.sources.map((s) => [s.id, s])),
    genres: new Map(c.genres.map((g) => [g.id, g.name])),
    releases: new Map(c.releases.map((r) => [r.id, r])),
    crateItemByRelease,
  };
  return idx;
}

function shopRef(s: DemoCatalog["shops"][number]): ShopRef {
  return { id: s.id, name: s.name, town: s.town, region: s.region };
}

export function toReleaseView(c: DemoCatalog, id: string): ReleaseView | null {
  const ix = indexes(c);
  const r = ix.releases.get(id);
  if (!r) return null;
  const label = r.labelId ? ix.labels.get(r.labelId) : undefined;
  const tracks: TrackView[] = (ix.tracksByRelease.get(r.id) ?? []).map((t) => {
    const rec = ix.recordings.get(t.recordingId)!;
    return {
      id: t.id,
      recordingId: rec.id,
      position: t.position,
      side: t.side,
      title: t.titleOverride ?? rec.title,
      version: rec.version,
      artists: rec.artistIds.map((a) => ix.artists.get(a) ?? "Unknown"),
      durationMs: rec.durationMs,
      isrc: rec.isrc,
      playable: !!rec.audioAsset,
      audioUrl: rec.audioAsset,
      bpm: rec.bpm ?? null,
    };
  });
  const seen = new Set<string>();
  const recommendations = (ix.evidenceByRelease.get(r.id) ?? [])
    .slice()
    .sort((a, b) => a.observedAt.localeCompare(b.observedAt))
    .filter((e) => {
      const k = `${e.shopId}|${e.sourcePostId}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((e) => ({
      shop: shopRef(ix.shops.get(e.shopId)!),
      type: e.recommendationType,
      observedAt: e.observedAt,
      url: e.canonicalUrl,
      sourceKind: ix.sources.get(e.sourceId)?.adapterType ?? "unknown",
      fictional: true,
      excerpt: e.excerpt,
    }));
  return {
    id: r.id,
    title: r.title,
    artists: r.artistIds.map((a) => ix.artists.get(a) ?? "Unknown"),
    label: label ? { name: label.name, style: label.labelStyle ?? null } : null,
    catalogueNumber: r.catalogueNumber,
    barcode: r.barcode,
    releaseDate: r.releaseDate,
    releaseDatePrecision: r.releaseDatePrecision,
    releaseType: r.releaseType,
    format: r.format,
    edition: r.edition,
    genres: r.genreIds.map((g) => ({ id: g, name: ix.genres.get(g) ?? g })),
    artwork: { front: r.artwork.front, back: r.artwork.back, dominant: r.artwork.dominant ?? null },
    tracks,
    recommendations,
    origin: "demo",
    crate: ix.crateItemByRelease.get(r.id) ?? null,
  };
}

function weekView(w: DemoCatalog["weeks"][number]): WeekView {
  return { id: w.id, label: w.label, startUtc: w.startUtc, endUtc: w.endUtc, timezone: w.timezone, localStartDate: w.localStartDate, localEndDate: w.localEndDate };
}

export class DemoCatalogRepository implements CatalogRepository {
  readonly origin = "demo" as const;
  private c = loadDemoCatalog();

  async listArchive(): Promise<ArchiveEntry[]> {
    const current = this.c.weeks[this.c.weeks.length - 1]?.id;
    return [...this.c.weeks].reverse().map((w) => {
      const crate = this.c.crates.find((k) => k.weekId === w.id)!;
      return {
        week: weekView(w),
        stats: crate.stats,
        covers: crate.items.slice(0, 5).map((i) => indexes(this.c).releases.get(i.releaseId)?.artwork.front ?? null),
        isCurrent: w.id === current,
      };
    });
  }

  async getCurrentCrate(): Promise<CrateView | null> {
    const w = this.c.weeks[this.c.weeks.length - 1];
    return w ? this.getCrate(w.id) : null;
  }

  async getCrate(weekId: string): Promise<CrateView | null> {
    const w = this.c.weeks.find((x) => x.id === weekId);
    const crate = this.c.crates.find((k) => k.weekId === weekId);
    if (!w || !crate) return null;
    const releases = crate.items.map((i) => toReleaseView(this.c, i.releaseId)!).filter(Boolean);
    const shopIds = new Set(crate.items.flatMap((i) => i.shopIds));
    const ix = indexes(this.c);
    return {
      id: crate.id,
      week: weekView(w),
      publishedAt: crate.publishedAt,
      scoringVersion: crate.scoringVersion,
      stats: crate.stats,
      releases,
      shops: [...shopIds].map((id) => shopRef(ix.shops.get(id)!)).sort((a, b) => a.name.localeCompare(b.name)),
      playlistCandidateCount: this.c.playlistCandidates.filter((p) => p.weekId === weekId).length,
      origin: "demo",
    };
  }

  async getPlaylistCandidates(weekId: string) {
    return this.c.playlistCandidates
      .filter((p) => p.weekId === weekId)
      .sort((a, b) => a.rank - b.rank)
      .map((p) => ({ recordingId: p.recordingId, releaseId: p.releaseId, rank: p.rank }));
  }

  async getRelease(id: string): Promise<ReleaseView | null> {
    return toReleaseView(this.c, id);
  }

  async listShops() {
    return this.c.shops.map((s) => ({ ...shopRef(s), specialisms: s.genreSpecialisms, independence: s.independenceStatus, blurb: s.blurb }));
  }
}

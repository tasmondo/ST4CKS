/**
 * Catalogue builder with release and recording deduplication (spec §30).
 *
 *  - Release identity: barcode → label+catalogue number → normalised
 *    artist+title+edition. Different editions remain separate releases.
 *    Conflicting catalogue numbers for the same artist/title raise a
 *    duplicate-review case rather than merging.
 *  - Recording identity: ISRC → normalised artist+title+version. Different
 *    mixes/versions are never merged; same version with materially different
 *    durations is flagged for review and kept separate.
 *  - Recommendations are never discarded when releases are consolidated:
 *    evidence references the surviving release id.
 */
import type { Artist, RecordLabel, Recording, Release, ReleaseTrack } from "@/types/domain";
import type { ExtractedRelease } from "./extract";
import { normaliseCatalogueNumber, normaliseName, normaliseVersion, stableId } from "./normalise";

export interface DuplicateCase {
  kind: "release" | "recording";
  reason: string;
  candidateIds: string[];
}

export interface FieldProvenance {
  /** shopIds that supplied this value. */
  shops: Set<string>;
  structured: boolean;
  value: string;
  conflicts: Array<{ value: string; shopId: string }>;
}

const DURATION_TOLERANCE_MS = 10_000;

function releaseTitleKey(title: string): string {
  return normaliseName(title.replace(/\b(EP|LP|12"|12”|album)\s*$/i, ""));
}

export class CatalogueBuilder {
  artists = new Map<string, Artist>();
  labels = new Map<string, RecordLabel>();
  releases = new Map<string, Release>();
  recordings = new Map<string, Recording>();
  tracks = new Map<string, ReleaseTrack>();
  duplicates: DuplicateCase[] = [];
  /** releaseId -> field -> provenance */
  provenance = new Map<string, Map<string, FieldProvenance>>();

  private byBarcode = new Map<string, string>();
  private byCat = new Map<string, string>();
  private byTitle = new Map<string, string[]>();
  private recordingByIsrc = new Map<string, string>();
  private recordingByKey = new Map<string, string[]>();

  constructor(private origin: "demo" | "live") {}

  artist(name: string): Artist {
    const n = normaliseName(name);
    const id = stableId("art", n);
    let a = this.artists.get(id);
    if (!a) {
      a = { id, displayName: name.trim(), normalisedName: n };
      this.artists.set(id, a);
    }
    return a;
  }

  label(name: string): RecordLabel {
    const n = normaliseName(name);
    const id = stableId("lab", n);
    let l = this.labels.get(id);
    if (!l) {
      l = { id, name: name.trim(), normalisedName: n, website: null };
      this.labels.set(id, l);
    }
    return l;
  }

  private note(releaseId: string, field: string, value: string | null, shopId: string, structured: boolean) {
    if (!value) return;
    let m = this.provenance.get(releaseId);
    if (!m) this.provenance.set(releaseId, (m = new Map()));
    const p = m.get(field);
    if (!p) {
      m.set(field, { shops: new Set([shopId]), structured, value, conflicts: [] });
      return;
    }
    const same = normaliseName(p.value) === normaliseName(value);
    if (same) {
      p.shops.add(shopId);
      p.structured ||= structured;
    } else if (!p.conflicts.some((c) => c.value === value && c.shopId === shopId)) {
      p.conflicts.push({ value, shopId });
    }
  }

  /** Resolve (or create) the release described by an extraction. */
  upsert(ex: ExtractedRelease, shopId: string): { releaseId: string; created: boolean } {
    const artistIds = ex.artists.map((a) => this.artist(a).id);
    const artistKey = ex.artists.map(normaliseName).sort().join("+");
    const titleKey = releaseTitleKey(ex.title);
    const editionKey = normaliseName(ex.edition ?? "");
    const catKey = normaliseCatalogueNumber(ex.catalogueNumber);
    const labelId = ex.label ? this.label(ex.label).id : null;
    const catIndexKey = labelId && catKey ? `${labelId}|${catKey}|${editionKey}` : null;
    const titleIndexKey = `${artistKey}|${titleKey}|${editionKey}`;

    let existingId: string | undefined;
    if (ex.barcode) existingId = this.byBarcode.get(ex.barcode);
    if (!existingId && catIndexKey) existingId = this.byCat.get(catIndexKey);
    if (!existingId) {
      const candidates = this.byTitle.get(titleIndexKey) ?? [];
      for (const cid of candidates) {
        const c = this.releases.get(cid)!;
        const cCat = normaliseCatalogueNumber(c.catalogueNumber);
        if (catKey && cCat && cCat !== catKey) {
          this.duplicates.push({
            kind: "release",
            reason: `Same artist/title but catalogue numbers differ (${c.catalogueNumber} vs ${ex.catalogueNumber})`,
            candidateIds: [cid],
          });
          continue;
        }
        existingId = cid;
        break;
      }
    }

    const structured = ex.method === "structured" || ex.method === "manual";
    let releaseId: string;
    let created = false;
    if (existingId) {
      releaseId = existingId;
      const r = this.releases.get(releaseId)!;
      // Fill gaps only; never overwrite with weaker evidence.
      if (!r.labelId && labelId) r.labelId = labelId;
      if (!r.catalogueNumber && ex.catalogueNumber) r.catalogueNumber = ex.catalogueNumber;
      if (!r.barcode && ex.barcode) r.barcode = ex.barcode;
      if (
        ex.releaseDate &&
        (!r.releaseDate || rankPrecision(ex.releaseDatePrecision) > rankPrecision(r.releaseDatePrecision))
      ) {
        r.releaseDate = ex.releaseDate;
        r.releaseDatePrecision = ex.releaseDatePrecision;
      }
      if (r.format === "unknown") r.format = ex.format;
      if (r.releaseType === "unknown") r.releaseType = ex.releaseType;
      for (const g of ex.genres) if (!r.genreIds.includes(g)) r.genreIds.push(g);
      if (!r.artwork.front && ex.artworkUrl) r.artwork.front = ex.artworkUrl;
    } else {
      created = true;
      releaseId = stableId("rel", artistKey, titleKey, editionKey, catKey);
      // Collision guard (distinct release with identical keys but conflicting cat no.)
      if (this.releases.has(releaseId)) releaseId = stableId("rel", artistKey, titleKey, editionKey, catKey, this.releases.size);
      const release: Release = {
        id: releaseId,
        title: ex.title.trim(),
        labelId,
        catalogueNumber: ex.catalogueNumber,
        barcode: ex.barcode,
        releaseDate: ex.releaseDate,
        releaseDatePrecision: ex.releaseDatePrecision,
        releaseType: ex.releaseType,
        edition: ex.edition,
        format: ex.format,
        artistIds,
        genreIds: [...ex.genres],
        artwork: { front: ex.artworkUrl, back: null, assetId: null },
        origin: this.origin,
      };
      this.releases.set(releaseId, release);
      if (ex.barcode) this.byBarcode.set(ex.barcode, releaseId);
      if (catIndexKey) this.byCat.set(catIndexKey, releaseId);
      this.byTitle.set(titleIndexKey, [...(this.byTitle.get(titleIndexKey) ?? []), releaseId]);
    }
    if (catIndexKey && !this.byCat.has(catIndexKey)) this.byCat.set(catIndexKey, releaseId);

    this.note(releaseId, "artist", ex.artists.join(", "), shopId, structured && ex.suppliedFields.includes("artist"));
    this.note(releaseId, "title", ex.title, shopId, structured && ex.suppliedFields.includes("title"));
    this.note(releaseId, "label", ex.label, shopId, structured && ex.suppliedFields.includes("label"));
    this.note(releaseId, "catalogueNumber", ex.catalogueNumber, shopId, structured && ex.suppliedFields.includes("catalogueNumber"));
    this.note(
      releaseId,
      "releaseDate",
      ex.releaseDate && ex.releaseDatePrecision === "day" ? ex.releaseDate : null,
      shopId,
      structured && ex.suppliedFields.includes("releaseDate"),
    );

    this.attachTracks(releaseId, ex, artistIds, shopId, structured);
    return { releaseId, created };
  }

  private attachTracks(releaseId: string, ex: ExtractedRelease, releaseArtistIds: string[], shopId: string, structured: boolean) {
    if (!ex.tracks.length) return;
    const existing = [...this.tracks.values()].filter((t) => t.releaseId === releaseId);
    const byPos = new Map(existing.map((t) => [`${t.disc}|${t.position}`, t]));
    for (const t of ex.tracks) {
      const key = `1|${t.position}`;
      if (byPos.has(key)) continue;
      const artistIds = t.artists?.length ? t.artists.map((a) => this.artist(a).id) : releaseArtistIds;
      const recordingId = this.resolveRecording(t.title, t.version, artistIds, t.durationMs, t.isrc);
      const track: ReleaseTrack = {
        id: stableId("trk", releaseId, 1, t.position),
        releaseId,
        recordingId,
        disc: 1,
        side: t.side,
        position: t.position,
        titleOverride: null,
      };
      this.tracks.set(track.id, track);
      byPos.set(key, track);
    }
    this.note(releaseId, "tracks", ex.tracks.map((t) => `${t.position}:${normaliseName(t.title)}`).join("|"), shopId, structured && ex.suppliedFields.includes("tracks"));
  }

  resolveRecording(
    title: string,
    version: string | null,
    artistIds: string[],
    durationMs: number | null,
    isrc: string | null,
  ): string {
    if (isrc) {
      const hit = this.recordingByIsrc.get(isrc);
      if (hit) return hit;
    }
    const key = `${[...artistIds].sort().join("+")}|${normaliseName(title)}|${normaliseVersion(version)}`;
    const candidates = this.recordingByKey.get(key) ?? [];
    for (const cid of candidates) {
      const c = this.recordings.get(cid)!;
      if (isrc && c.isrc && c.isrc !== isrc) continue; // different ISRC = different recording
      if (durationMs && c.durationMs && Math.abs(durationMs - c.durationMs) > DURATION_TOLERANCE_MS) {
        this.duplicates.push({
          kind: "recording",
          reason: `"${title}" matches by name/version but durations differ by ${Math.round(Math.abs(durationMs - c.durationMs) / 1000)}s`,
          candidateIds: [cid],
        });
        continue;
      }
      if (!c.durationMs && durationMs) c.durationMs = durationMs;
      if (!c.isrc && isrc) {
        c.isrc = isrc;
        this.recordingByIsrc.set(isrc, cid);
      }
      return cid;
    }
    let id = stableId("rec", key, isrc ?? "");
    if (this.recordings.has(id)) id = stableId("rec", key, isrc ?? "", this.recordings.size);
    const rec: Recording = {
      id,
      title: title.trim(),
      normalisedTitle: normaliseName(title),
      version: version && normaliseVersion(version) ? version : version ?? null,
      isrc,
      durationMs,
      artistIds,
      audioAsset: null,
    };
    this.recordings.set(id, rec);
    this.recordingByKey.set(key, [...candidates, id]);
    if (isrc) this.recordingByIsrc.set(isrc, id);
    return id;
  }

  tracksFor(releaseId: string): ReleaseTrack[] {
    return [...this.tracks.values()]
      .filter((t) => t.releaseId === releaseId)
      .sort((a, b) => a.disc - b.disc || a.position.localeCompare(b.position, "en", { numeric: true }));
  }
}

function rankPrecision(p: string): number {
  return { day: 3, month: 2, year: 1, unknown: 0 }[p] ?? 0;
}

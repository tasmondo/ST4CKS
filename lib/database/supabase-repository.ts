/**
 * Live catalogue repository (Supabase/Postgres). Reads only published,
 * independently sourced data through RLS with the publishable key.
 * Live mode never substitutes demonstration data: if Supabase is not
 * configured or a query fails, a RepositoryUnavailableError is raised and
 * the UI shows an honest error state.
 */
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverConfig } from "@/lib/config/env";
import { GENRE_BY_ID } from "@/features/metadata/genres";
import { formatWeekRange } from "@/features/discovery/week";
import type { ArchiveEntry, CrateView, ReleaseView, ShopRef, WeekView } from "@/types/view";
import { RepositoryUnavailableError, type CatalogRepository } from "./repository";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows from PostgREST joins are untyped until generated DB types exist
type Row = Record<string, any>;

function client(): SupabaseClient {
  if (!serverConfig.supabaseUrl || !serverConfig.supabaseKey) {
    throw new RepositoryUnavailableError("Live mode is selected but Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).");
  }
  return createClient(serverConfig.supabaseUrl, serverConfig.supabaseKey, { auth: { persistSession: false } });
}

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new RepositoryUnavailableError(`Catalogue query failed: ${res.error.message}`);
  return res.data as T;
}

function weekView(w: Row): WeekView {
  const toLocal = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: w.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const localStartDate = toLocal(w.start_timestamp);
  const localEndDate = toLocal(new Date(new Date(w.end_timestamp).getTime() - 3600_000).toISOString());
  return { id: w.week_key, label: formatWeekRange({ localStartDate, localEndDate }), startUtc: w.start_timestamp, endUtc: w.end_timestamp, timezone: w.timezone, localStartDate, localEndDate };
}

const RELEASE_SELECT = `
  id, title, catalogue_number, barcode, release_date, release_date_precision, release_type, edition, format, origin,
  label:record_labels ( name, label_style ),
  front:media_assets!releases_artwork_asset_id_fkey ( storage_reference, permitted_uses ),
  back:media_assets!releases_back_artwork_asset_id_fkey ( storage_reference, permitted_uses ),
  release_artists ( display_order, artist:artists ( display_name ) ),
  release_genres ( genre_id ),
  release_tracks ( id, side, position, disc_number, track_title_override,
    recording:recordings ( id, title, version, isrc, independently_sourced_duration,
      recording_artists ( display_order, artist:artists ( display_name ) ) ) ),
  discovery_evidence ( recommendation_type, observed_date,
    shop:record_shops ( id, name, location, region ),
    post:source_posts ( canonical_url, source:discovery_sources ( adapter_type ) ) )
`;

/** Artwork is shown only when its recorded rights permit display; otherwise the UI falls back to the generic sleeve. */
export function displayableArtwork(asset: { storage_reference?: string | null; permitted_uses?: string[] | null } | null | undefined): string | null {
  return asset?.storage_reference && asset.permitted_uses?.includes("display") ? asset.storage_reference : null;
}

function toRelease(r: Row, crate?: ReleaseView["crate"]): ReleaseView {
  const byOrder = (a: Row, b: Row) => a.display_order - b.display_order;
  return {
    id: r.id,
    title: r.title,
    artists: (r.release_artists ?? []).sort(byOrder).map((a: Row) => a.artist.display_name),
    label: r.label ? { name: r.label.name, style: r.label.label_style ?? null } : null,
    catalogueNumber: r.catalogue_number,
    barcode: r.barcode,
    releaseDate: r.release_date,
    releaseDatePrecision: r.release_date_precision,
    releaseType: r.release_type,
    format: r.format,
    edition: r.edition,
    genres: (r.release_genres ?? []).map((g: Row) => ({ id: g.genre_id, name: GENRE_BY_ID.get(g.genre_id)?.name ?? g.genre_id })),
    artwork: { front: displayableArtwork(r.front), back: displayableArtwork(r.back), dominant: null },
    tracks: (r.release_tracks ?? [])
      .sort((a: Row, b: Row) => a.disc_number - b.disc_number || String(a.position).localeCompare(String(b.position), "en", { numeric: true }))
      .map((t: Row) => ({
        id: t.id,
        recordingId: t.recording.id,
        position: t.position,
        side: t.side,
        title: t.track_title_override ?? t.recording.title,
        version: t.recording.version,
        artists: (t.recording.recording_artists ?? []).sort(byOrder).map((a: Row) => a.artist.display_name),
        durationMs: t.recording.independently_sourced_duration,
        isrc: t.recording.isrc,
        // Live mode has no independently licensed audio unless an asset is attached.
        playable: false,
        audioUrl: null,
        bpm: null,
      })),
    recommendations: (r.discovery_evidence ?? []).map((e: Row) => ({
      shop: { id: e.shop.id, name: e.shop.name, town: e.shop.location, region: e.shop.region },
      type: e.recommendation_type,
      observedAt: e.observed_date,
      url: e.post?.canonical_url ?? null,
      sourceKind: e.post?.source?.adapter_type ?? "unknown",
      fictional: false,
    })),
    origin: "live",
    crate: crate ?? null,
  };
}

export class SupabaseCatalogRepository implements CatalogRepository {
  readonly origin = "live" as const;

  async listArchive(): Promise<ArchiveEntry[]> {
    const sb = client();
    const weeks = must(await sb.from("discovery_weeks").select("*, weekly_crates ( stats, is_current_version )").eq("publication_status", "published").order("start_timestamp", { ascending: false }).limit(52));
    return (weeks as Row[]).map((w, i) => {
      const crate = (w.weekly_crates ?? []).find((c: Row) => c.is_current_version);
      return { week: weekView(w), stats: crate?.stats ?? { releaseCount: 0, trackCount: 0, shopCount: 0, playableTrackCount: 0 }, covers: [], isCurrent: i === 0 };
    });
  }

  async getCurrentCrate(): Promise<CrateView | null> {
    const sb = client();
    const w = must(await sb.from("discovery_weeks").select("week_key").eq("publication_status", "published").order("start_timestamp", { ascending: false }).limit(1)) as Row[];
    return w[0] ? this.getCrate(w[0].week_key) : null;
  }

  async getCrate(weekKey: string): Promise<CrateView | null> {
    const sb = client();
    const weeks = must(await sb.from("discovery_weeks").select("*").eq("week_key", weekKey).limit(1)) as Row[];
    const w = weeks[0];
    if (!w) return null;
    const crates = must(await sb.from("weekly_crates").select("id, publication_timestamp, stats, crate_items ( release_id, score, display_rank )").eq("discovery_week_id", w.id).eq("is_current_version", true).limit(1)) as Row[];
    const crate = crates[0];
    if (!crate) return null;
    const items = (crate.crate_items as Row[]).sort((a, b) => a.display_rank - b.display_rank);
    const rels = items.length ? (must(await sb.from("releases").select(RELEASE_SELECT).in("id", items.map((i) => i.release_id))) as Row[]) : [];
    const byId = new Map(rels.map((r) => [r.id, r]));
    const releases = items.filter((i) => byId.has(i.release_id)).map((i) => toRelease(byId.get(i.release_id)!, { weekId: weekKey, rank: i.display_rank, score: Number(i.score), components: {} }));
    const shops = new Map<string, ShopRef>();
    for (const r of releases) for (const rec of r.recommendations) shops.set(rec.shop.id, rec.shop);
    const pc = await sb.from("weekly_playlist_candidates").select("recording_id", { count: "exact", head: true }).eq("discovery_week_id", w.id);
    return {
      id: crate.id,
      week: weekView(w),
      publishedAt: crate.publication_timestamp,
      scoringVersion: "cr4tes-rds-1.0.0",
      stats: crate.stats,
      releases,
      shops: [...shops.values()],
      playlistCandidateCount: pc.count ?? 0,
      origin: "live",
    };
  }

  async getPlaylistCandidates(weekKey: string) {
    const sb = client();
    const weeks = must(await sb.from("discovery_weeks").select("id").eq("week_key", weekKey).limit(1)) as Row[];
    if (!weeks[0]) return [];
    const rows = must(await sb.from("weekly_playlist_candidates").select("recording_id, release_id, rank").eq("discovery_week_id", weeks[0].id).order("rank")) as Row[];
    return rows.map((r) => ({ recordingId: r.recording_id as string, releaseId: r.release_id as string, rank: r.rank as number }));
  }

  async getRelease(id: string): Promise<ReleaseView | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const rows = must(await client().from("releases").select(RELEASE_SELECT).eq("id", id).limit(1)) as Row[];
    return rows[0] ? toRelease(rows[0]) : null;
  }

  async listShops() {
    const rows = must(await client().from("record_shops").select("id, name, location, region, genre_specialisms, independence_status").eq("origin", "live")) as Row[];
    return rows.map((s) => ({ id: s.id, name: s.name, town: s.location, region: s.region, specialisms: s.genre_specialisms, independence: s.independence_status }));
  }
}

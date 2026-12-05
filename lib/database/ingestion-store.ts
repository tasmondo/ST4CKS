/**
 * Postgres implementation of the live ingestion store, over a direct
 * service connection (DATABASE_URL). This bypasses RLS, so it is used only
 * by the worker (cron route / CLI), never with user input.
 *
 * Idempotency: every catalogue row's UUID is derived from the pipeline's
 * deterministic key (lib/database/ids.ts), so re-running on the same posts
 * rewrites the same rows. All pipeline output is written in one transaction.
 */
import "server-only";
import postgres from "postgres";
import type { NormalisedSourceItem, RecordShop } from "@/types/domain";
import type { IngestionRunRecord } from "@/features/ingestion/runner";
import type { LiveIngestionStore, LiveSource, PersistReport, PublishOutcome } from "@/features/ingestion/live-worker";
import type { PipelineResult } from "@/features/discovery/pipeline";
import type { WeekPlan } from "@/features/ingestion/live-plan";
import { sameCrate } from "@/features/ingestion/live-plan";
import { sourcePostKey } from "@/features/discovery/pipeline";
import { stableId } from "@/features/metadata/normalise";
import { GENRES, GENRE_BY_ID } from "@/features/metadata/genres";
import { redactSecrets } from "@/lib/security/sanitize";
import { toUuid } from "./ids";

type Sql = postgres.Sql;
type Tx = postgres.TransactionSql;

/** Posts keep their extraction text this long; apply_retention() then minimises them to the title. */
const POST_RETENTION_DAYS = 180;
const MAX_POST_TEXT = 20_000;
const LOCK_KEY = "cr4tes:live-ingestion";

export const postUuid = (item: NormalisedSourceItem) => toUuid(stableId("post", sourcePostKey(item)));

const iso = (v: Date | string | null | undefined) => (v == null ? null : new Date(v).toISOString());

export interface ClaimedJob {
  id: string;
  attemptCount: number;
  payload: Record<string, unknown>;
}

export class PostgresIngestionStore implements LiveIngestionStore {
  constructor(private readonly sql: Sql) {}

  /** prepare:false keeps it compatible with transaction-mode poolers (Supabase Supavisor). */
  static fromUrl(url: string): PostgresIngestionStore {
    return new PostgresIngestionStore(postgres(url, { max: 4, prepare: false, onnotice: () => {}, connect_timeout: 10 }));
  }

  close(): Promise<void> {
    return this.sql.end({ timeout: 5 });
  }

  /** Runs fn only if no other worker holds the ingestion lock; returns null otherwise. */
  async withExclusiveRun<T>(fn: () => Promise<T>): Promise<T | null> {
    const conn = await this.sql.reserve();
    try {
      const [row] = await conn`select pg_try_advisory_lock(hashtext(${LOCK_KEY})) as ok`;
      if (!row?.ok) return null;
      try {
        return await fn();
      } finally {
        await conn`select pg_advisory_unlock(hashtext(${LOCK_KEY}))`;
      }
    } finally {
      conn.release();
    }
  }

  /* ----------------------------- job queue ----------------------------- */

  async enqueueJob(type: string, idempotencyKey: string, payload: Record<string, unknown> = {}): Promise<boolean> {
    const rows = await this.sql`
      insert into public.jobs (job_type, idempotency_key, payload)
      values (${type}, ${idempotencyKey}, ${this.sql.json(payload as postgres.JSONValue)})
      on conflict (idempotency_key) where status <> 'cancelled' do nothing
      returning id`;
    return rows.length > 0;
  }

  async claimJob(owner: string, type: string, leaseMinutes: number): Promise<ClaimedJob | null> {
    const [j] = await this.sql`select * from public.claim_jobs(${owner}, 1, make_interval(mins => ${leaseMinutes}), array[${type}]::text[])`;
    return j ? { id: j.id, attemptCount: j.attempt_count, payload: j.payload ?? {} } : null;
  }

  async completeJob(id: string, owner: string): Promise<void> {
    await this.sql`select public.complete_job(${id}, ${owner})`;
  }

  async failJob(id: string, owner: string, error: string, retryable: boolean): Promise<void> {
    await this.sql`select public.fail_job(${id}, ${owner}, ${redactSecrets(error)}, ${retryable})`;
  }

  /* ------------------------------ sources ------------------------------ */

  async loadSources(): Promise<{ shops: RecordShop[]; sources: LiveSource[] }> {
    const shopRows = await this.sql`select * from public.record_shops where origin = 'live' order by id`;
    const shops: RecordShop[] = shopRows.map((s) => ({
      id: s.id,
      name: s.name,
      town: s.location,
      region: s.region,
      website: s.website,
      socialHandles: {},
      genreSpecialisms: s.genre_specialisms ?? [],
      independenceStatus: s.independence_status,
      activeStatus: s.active_status,
      origin: "live",
    }));
    const rows = await this.sql`
      select s.*, extract(epoch from s.refresh_interval)::int / 60 as refresh_minutes, p.permission_basis,
             r.started_at as last_attempt_at, r.retry_after
        from public.discovery_sources s
        left join public.source_permissions p on p.source_id = s.id
        left join lateral (
          select started_at, retry_after from public.ingestion_runs ir
           where ir.source_id = s.id order by started_at desc limit 1) r on true
       where s.origin = 'live'
       order by s.id`;
    const sources: LiveSource[] = rows.map((s) => ({
      id: s.id,
      shopId: s.shop_id,
      adapterType: s.adapter_type,
      endpoint: s.endpoint,
      configuration: s.configuration ?? {},
      permissionStatus: s.permission_status,
      permissionBasis: s.permission_basis ?? null,
      refreshIntervalMinutes: Math.max(1, Number(s.refresh_minutes)),
      enabled: s.enabled,
      operationalStatus: s.operational_status,
      lastSuccessfulIngestion: iso(s.last_successful_ingestion),
      sourceQuality: Number(s.source_quality),
      origin: "live",
      allowedDomains: s.allowed_domains ?? [],
      etag: s.etag,
      lastModified: s.last_modified,
      lastAttemptAt: iso(s.last_attempt_at),
      retryAfter: iso(s.retry_after),
    }));
    return { shops, sources };
  }

  async recordRuns(runs: IngestionRunRecord[], jobId: string | null, now: Date): Promise<void> {
    if (!runs.length) return;
    await this.sql.begin(async (tx) => {
      for (const r of runs) {
        const retryAfter = r.retryAfterSeconds ? new Date(now.getTime() + r.retryAfterSeconds * 1000) : null;
        await tx`
          insert into public.ingestion_runs (source_id, job_id, started_at, finished_at, status, item_count, error_summary, retryable, retry_after)
          values (${r.sourceId}, ${jobId}, ${now}, now(), ${r.status}, ${r.itemCount}, ${r.error ? redactSecrets(r.error).slice(0, 500) : null}, ${r.retryable}, ${retryAfter})`;
        const ok = r.status === "ok" || r.status === "not_modified";
        const health = ok ? "healthy" : r.status === "rate_limited" || r.status === "error" ? "degraded" : r.status === "skipped" ? null : "failing";
        await tx`
          update public.discovery_sources set
            etag = case when ${r.status} = 'ok' then ${r.etag ?? null} else etag end,
            last_modified = case when ${r.status} = 'ok' then ${r.lastModified ?? null} else last_modified end,
            operational_status = coalesce(${health}, operational_status),
            last_successful_ingestion = case when ${ok} then ${now} else last_successful_ingestion end
          where id = ${r.sourceId}`;
      }
    });
  }

  /* ------------------------------- posts ------------------------------- */

  async savePosts(items: NormalisedSourceItem[], now: Date): Promise<number> {
    if (!items.length) return 0;
    const rows = items.map((i) => ({
      id: postUuid(i),
      source_id: i.sourceId,
      external_identifier: i.externalIdentifier,
      canonical_url: i.canonicalUrl,
      publication_date: i.publishedAt,
      ingestion_date: now.toISOString(),
      // Minimised: what extraction needs, nothing else (no images are copied).
      permitted_content: { title: i.title, text: i.text.slice(0, MAX_POST_TEXT), structured: i.structured, imageUrls: i.imageUrls },
      content_hash: i.contentHash,
      retain_until: new Date(new Date(i.publishedAt).getTime() + POST_RETENTION_DAYS * 86_400_000).toISOString(),
    }));
    let inserted = 0;
    for (let k = 0; k < rows.length; k += 200) {
      const batch = rows.slice(k, k + 200);
      const res = await this.sql`
        insert into public.source_posts ${this.sql(batch as never, "id", "source_id", "external_identifier", "canonical_url", "publication_date", "ingestion_date", "permitted_content", "content_hash", "retain_until")}
        on conflict do nothing returning id`;
      inserted += res.length;
    }
    return inserted;
  }

  async loadPosts(from: Date, to: Date): Promise<NormalisedSourceItem[]> {
    const rows = await this.sql`
      select p.*, s.shop_id from public.source_posts p
        join public.discovery_sources s on s.id = p.source_id
       where s.origin = 'live' and p.publication_date >= ${from} and p.publication_date <= ${to}
       order by p.publication_date, p.id`;
    return rows.map((p) => {
      const c = (p.permitted_content ?? {}) as { title?: string; text?: string; structured?: Record<string, unknown> | null; imageUrls?: string[] };
      return {
        sourceId: p.source_id,
        shopId: p.shop_id,
        externalIdentifier: p.external_identifier,
        canonicalUrl: p.canonical_url,
        publishedAt: iso(p.publication_date)!,
        retrievedAt: iso(p.ingestion_date)!,
        title: c.title ?? "",
        text: c.text ?? "",
        structured: c.structured ?? null,
        imageUrls: c.imageUrls ?? [],
        contentHash: p.content_hash,
      };
    });
  }

  /* --------------------------- publication state --------------------------- */

  async publishedWeekIds(): Promise<Set<string>> {
    const rows = await this.sql`select week_key from public.discovery_weeks where publication_status = 'published'`;
    return new Set(rows.map((r) => r.week_key as string));
  }

  async firstIngestionAt(): Promise<Date | null> {
    const [r] = await this.sql`
      select min(ir.started_at) as first from public.ingestion_runs ir
        join public.discovery_sources s on s.id = ir.source_id
       where s.origin = 'live' and ir.status in ('ok', 'not_modified')`;
    return r?.first ? new Date(r.first) : null;
  }

  async publishedReleaseKeysBefore(weekStart: Date): Promise<string[]> {
    const rows = await this.sql`
      select distinct r.pipeline_key from public.crate_items ci
        join public.weekly_crates c on c.id = ci.crate_id and c.is_current_version
        join public.discovery_weeks w on w.id = c.discovery_week_id
        join public.releases r on r.id = ci.release_id
       where w.start_timestamp < ${weekStart} and r.pipeline_key is not null`;
    return rows.map((r) => r.pipeline_key as string);
  }

  /* ------------------------------ persistence ------------------------------ */

  async persist({ result, plan, now }: { result: PipelineResult; plan: WeekPlan; now: Date }): Promise<PersistReport> {
    return this.sql.begin(async (tx) => {
      const cat = result.catalogue;
      const u = toUuid;

      await upsert(tx, "genres", ["id", "name", "parent_genre_id", "aliases"], GENRES.map((g) => ({ id: g.id, name: g.name, parent_genre_id: g.parentId, aliases: g.aliases })), "(id) do update set name = excluded.name, parent_genre_id = excluded.parent_genre_id, aliases = excluded.aliases");

      await upsert(tx, "record_labels", ["id", "name", "normalised_name", "website"], [...cat.labels.values()].map((l) => ({ id: u(l.id), name: l.name, normalised_name: l.normalisedName, website: l.website })), "(id) do update set name = excluded.name, normalised_name = excluded.normalised_name");

      await upsert(tx, "artists", ["id", "display_name", "normalised_name"], [...cat.artists.values()].map((a) => ({ id: u(a.id), display_name: a.displayName, normalised_name: a.normalisedName })), "(id) do update set display_name = excluded.display_name, normalised_name = excluded.normalised_name");

      const releases = [...cat.releases.values()];
      await upsert(
        tx,
        "releases",
        ["id", "pipeline_key", "title", "label_id", "catalogue_number", "barcode", "release_date", "release_date_precision", "release_type", "edition", "format", "origin"],
        releases.map((r) => ({
          id: u(r.id),
          pipeline_key: r.id,
          title: r.title,
          label_id: r.labelId ? u(r.labelId) : null,
          catalogue_number: r.catalogueNumber,
          barcode: r.barcode,
          release_date: r.releaseDate,
          release_date_precision: r.releaseDatePrecision,
          release_type: r.releaseType,
          edition: r.edition,
          format: r.format,
          origin: "live",
        })),
        `(id) do update set title = excluded.title, label_id = excluded.label_id, catalogue_number = excluded.catalogue_number, barcode = excluded.barcode,
           release_date = excluded.release_date, release_date_precision = excluded.release_date_precision, release_type = excluded.release_type,
           edition = excluded.edition, format = excluded.format`,
      );
      await upsert(tx, "release_artists", ["release_id", "artist_id", "role", "display_order"], releases.flatMap((r) => r.artistIds.map((a, i) => ({ release_id: u(r.id), artist_id: u(a), role: "primary", display_order: i }))), "(release_id, artist_id, role) do update set display_order = excluded.display_order");
      await upsert(tx, "release_genres", ["release_id", "genre_id", "source", "confidence"], releases.flatMap((r) => r.genreIds.filter((g) => GENRE_BY_ID.has(g)).map((g) => ({ release_id: u(r.id), genre_id: g, source: "pipeline", confidence: 1 }))), "do nothing");

      const recordings = [...cat.recordings.values()];
      await upsert(tx, "recordings", ["id", "title", "normalised_title", "isrc", "version", "independently_sourced_duration"], recordings.map((r) => ({ id: u(r.id), title: r.title, normalised_title: r.normalisedTitle, isrc: r.isrc, version: r.version, independently_sourced_duration: r.durationMs && r.durationMs > 0 ? r.durationMs : null })), "(id) do update set title = excluded.title, normalised_title = excluded.normalised_title, isrc = excluded.isrc, version = excluded.version, independently_sourced_duration = excluded.independently_sourced_duration");
      await upsert(tx, "recording_artists", ["recording_id", "artist_id", "role", "display_order"], recordings.flatMap((r) => r.artistIds.map((a, i) => ({ recording_id: u(r.id), artist_id: u(a), role: "primary", display_order: i }))), "(recording_id, artist_id, role) do update set display_order = excluded.display_order");
      await upsert(tx, "release_tracks", ["id", "release_id", "recording_id", "disc_number", "side", "position", "track_title_override"], [...cat.tracks.values()].map((t) => ({ id: u(t.id), release_id: u(t.releaseId), recording_id: u(t.recordingId), disc_number: t.disc, side: t.side, position: t.position, track_title_override: t.titleOverride })), "(id) do update set recording_id = excluded.recording_id, side = excluded.side, track_title_override = excluded.track_title_override");

      await upsert(tx, "discovery_evidence", ["id", "release_id", "source_post_id", "shop_id", "recommendation_type", "observed_date", "extraction_confidence"], result.evidence.map((e) => ({ id: u(e.id), release_id: u(e.releaseId), source_post_id: u(e.sourcePostId), shop_id: e.shopId, recommendation_type: e.recommendationType, observed_date: e.observedAt, extraction_confidence: Math.round(e.extractionConfidence * 100) / 100 })), "do nothing");

      // Weeks.
      await upsert(tx, "discovery_weeks", ["week_key", "start_timestamp", "end_timestamp", "timezone"], plan.weeks.map((w) => ({ week_key: w.id, start_timestamp: w.startUtc.toISOString(), end_timestamp: w.endUtc.toISOString(), timezone: w.timezone })), "(week_key) do nothing");
      const weekRows = await tx`select id, week_key from public.discovery_weeks where week_key in ${tx(plan.weeks.map((w) => w.id))}`;
      const weekUuid = new Map(weekRows.map((r) => [r.week_key as string, r.id as string]));

      for (const wr of result.weeks) {
        const wid = weekUuid.get(wr.week.id)!;
        await upsert(tx, "release_scores", ["release_id", "discovery_week_id", "component_scores", "total_score", "eligible", "ineligibility_reasons", "scoring_version"], wr.scores.map((s) => ({ release_id: u(s.releaseId), discovery_week_id: wid, component_scores: s.components, total_score: s.total, eligible: s.eligible, ineligibility_reasons: s.ineligibilityReasons, scoring_version: s.scoringVersion })), "(release_id, discovery_week_id, scoring_version) do update set component_scores = excluded.component_scores, total_score = excluded.total_score, eligible = excluded.eligible, ineligibility_reasons = excluded.ineligibility_reasons");
        // Machine classifications are replaced each run; administrator decisions (reviewer set) are kept.
        await tx`delete from public.release_classifications where discovery_week_id = ${wid} and reviewer is null`;
        await upsert(tx, "release_classifications", ["release_id", "discovery_week_id", "classification", "confidence", "reason"], wr.classifications.map((c) => ({ release_id: u(c.releaseId), discovery_week_id: wid, classification: c.classification, confidence: Math.round(c.confidence * 100) / 100, reason: c.reason })), null);
      }

      const before = await tx`select count(*)::int as n from public.review_queue`;
      await upsert(tx, "review_queue", ["kind", "source_post_id", "release_id", "reason", "dedupe_key"], result.review.map((r) => ({ kind: r.kind, source_post_id: r.sourcePostId ? u(r.sourcePostId) : null, release_id: r.releaseId ? u(r.releaseId) : null, reason: r.reason.slice(0, 1000), dedupe_key: r.id })), "(dedupe_key) where dedupe_key is not null do nothing");
      const after = await tx`select count(*)::int as n from public.review_queue`;

      // Publication.
      const published: PublishOutcome[] = [];
      const due = new Set(plan.publish.map((w) => w.id));
      for (const wr of result.weeks.filter((w) => due.has(w.week.id))) {
        const wid = weekUuid.get(wr.week.id)!;
        const items = wr.crate.items.map((i) => ({ releaseKey: i.releaseId, rank: i.displayRank }));
        const current = await tx`
          select r.pipeline_key as release_key, ci.display_rank as rank, c.version from public.weekly_crates c
            join public.crate_items ci on ci.crate_id = c.id join public.releases r on r.id = ci.release_id
           where c.discovery_week_id = ${wid} and c.is_current_version`;
        const status = await tx`select publication_status from public.discovery_weeks where id = ${wid}`;
        if (status[0]?.publication_status === "published" && sameCrate(items, current.map((c) => ({ releaseKey: c.release_key, rank: c.rank })))) {
          published.push({ week: wr.week.id, status: "unchanged", version: current[0]?.version ?? null, releases: items.length });
          continue;
        }
        const pItems = wr.crate.items.map((i) => ({ release_id: u(i.releaseId), score: i.score, display_rank: i.displayRank }));
        const [crate] = await tx`select public.publish_crate(${wid}, ${wr.crate.title}, ${tx.json(pItems)}, ${tx.json(wr.crate.stats)}) as id`;
        await tx`delete from public.weekly_playlist_candidates where discovery_week_id = ${wid}`;
        await upsert(tx, "weekly_playlist_candidates", ["discovery_week_id", "recording_id", "release_id", "rank", "selection_reason"], wr.playlist.map((p) => ({ discovery_week_id: wid, recording_id: u(p.recordingId), release_id: u(p.releaseId), rank: p.rank, selection_reason: p.selectionReason })), null);
        const [v] = await tx`select version from public.weekly_crates where id = ${crate!.id}`;
        await tx`insert into public.audit_events (action, entity_type, entity_id, details)
                 values ('crate_published', 'weekly_crate', ${crate!.id}, ${tx.json({ week: wr.week.id, version: v!.version, releases: items.length, at: now.toISOString() })})`;
        published.push({ week: wr.week.id, status: "published", version: v!.version, releases: items.length });
      }

      return { releases: releases.length, evidence: result.evidence.length, reviewItemsAdded: after[0]!.n - before[0]!.n, published };
    });
  }
}

/** Batched INSERT … ON CONFLICT. `conflict` is trusted SQL from this module, never user input. */
async function upsert(tx: Tx, table: string, columns: string[], rows: Array<Record<string, unknown>>, conflict: string | null) {
  for (let k = 0; k < rows.length; k += 500) {
    const batch = rows.slice(k, k + 500).map((r) => Object.fromEntries(columns.map((c) => [c, jsonish(r[c], tx)])));
    const onConflict = conflict ? tx.unsafe(`on conflict ${conflict}`) : tx``;
    await tx`insert into ${tx("public." + table)} ${tx(batch as never, ...columns)} ${onConflict}`;
  }
}

function jsonish(v: unknown, tx: Tx) {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? tx.json(v as postgres.JSONValue) : v;
}

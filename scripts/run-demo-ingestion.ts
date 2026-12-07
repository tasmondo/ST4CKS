/**
 * Process the demonstration fixtures through the real adapters + pipeline and
 * write fixtures/generated/demo-catalog.json, which the demo-mode app serves.
 *
 *   npm run ingest:demo
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runDemoIngestion } from "@/features/ingestion/demo-run";
import { GENRES } from "@/features/metadata/genres";
import { formatWeekRange } from "@/features/discovery/week";
import { normaliseCatalogueNumber, stableHash } from "@/features/metadata/normalise";
import { CLASSIFICATION_LABEL } from "@/features/metadata/classify";
import type { MediaAsset } from "@/types/domain";
import { pieceFor } from "./demo/pieces";

const ROOT = path.resolve(import.meta.dirname, "..");
const FIX = path.join(ROOT, "fixtures/demo");

const LABEL_PAPERS = ["#efe9dc", "#d8c9a3", "#c9302c", "#1d4e89", "#f2c14e", "#2a9d8f", "#e9ecef", "#111111", "#7b2cbf", "#f4a261", "#9ebc9f", "#e76f51"];
const MOTIFS = ["rings", "split", "sunburst", "type", "stripe", "dot"];

async function main() {
  const { shops, sources, runs, pipeline, items } = await runDemoIngestion(FIX);
  const world = JSON.parse(readFileSync(path.join(FIX, "world.json"), "utf8")) as {
    releases: Array<{ key: string; cat: string; label: string; playable: { style: string; bpm: number } | null; back: string | null; tracks: Array<{ position: string; durationMs: number }> }>;
  };
  const cat = pipeline.catalogue;

  // Link genuine demo audio (only where a real file exists or will be generated).
  const assets: MediaAsset[] = [];
  for (const wr of world.releases.filter((r) => r.playable)) {
    const rel = [...cat.releases.values()].find((r) => normaliseCatalogueNumber(r.catalogueNumber) === normaliseCatalogueNumber(wr.cat));
    if (!rel) {
      console.warn(`Playable release ${wr.key} (${wr.cat}) not found in catalogue`);
      continue;
    }
    const lead = cat.tracksFor(rel.id)[0];
    const rec = lead && cat.recordings.get(lead.recordingId);
    if (!rec) continue;
    const audioPath = `/demo-audio/${wr.playable!.style}.mp3`;
    rec.audioAsset = audioPath;
    rec.bpm = wr.playable!.bpm;
    rec.durationMs = wr.tracks[0]!.durationMs;
    assets.push({ id: `asset_audio_${wr.playable!.style}`, kind: "audio", path: audioPath, provenance: "Synthesised for CR4TES by scripts/generate-audio.ts (original composition, no samples)", rights: "Original work created for this project; CC0-1.0 dedication", permittedUses: ["demo-playback", "testing"], generator: "scripts/generate-audio.ts" });
  }

  // The first ten releases in the current week's crate get an original piece each as their lead track
  // (scripts/demo/pieces.ts), replacing any style audio linked above.
  const currentWeek = pipeline.weeks[pipeline.weeks.length - 1];
  const used = new Set<string>();
  for (const item of [...(currentWeek?.crate.items ?? [])].sort((a, b) => a.displayRank - b.displayRank).slice(0, 10)) {
    const rel = cat.releases.get(item.releaseId);
    const lead = rel && cat.tracksFor(rel.id)[0];
    const rec = lead && cat.recordings.get(lead.recordingId);
    if (!rel || !rec) throw new Error(`crate item ${item.releaseId} has no lead recording`);
    const piece = pieceFor(rel.genreIds, used);
    used.add(piece.id);
    const prev = rec.audioAsset;
    const audioPath = `/demo-audio/${piece.id}.mp3`;
    rec.audioAsset = audioPath;
    rec.bpm = piece.bpm;
    rec.durationMs = piece.durationMs;
    const i = assets.findIndex((a) => a.path === prev);
    if (i >= 0) assets.splice(i, 1);
    assets.push({ id: `asset_audio_${piece.id}`, kind: "audio", path: audioPath, provenance: "Synthesised for CR4TES by scripts/generate-audio.ts (original composition, no samples)", rights: "Original work created for this project; CC0-1.0 dedication", permittedUses: ["demo-playback", "testing"], generator: "scripts/generate-audio.ts" });
  }

  // Back sleeves, dominant colours, label styles, artwork provenance.
  for (const r of cat.releases.values()) {
    const front = r.artwork.front;
    if (front) {
      const file = path.join(ROOT, "public", front);
      if (existsSync(file)) {
        const svg = readFileSync(file, "utf8");
        r.artwork.dominant = /fill="(#[0-9a-fA-F]{6})"/.exec(svg)?.[1] ?? undefined;
        const back = front.replace(/\.svg$/, "-back.svg");
        if (existsSync(path.join(ROOT, "public", back))) r.artwork.back = back;
        r.artwork.assetId = `asset_sleeve_${r.id}`;
        assets.push({ id: r.artwork.assetId, kind: "sleeve_front", path: front, provenance: "Procedurally generated original artwork (scripts/demo/artwork.ts)", rights: "Original work created for this project; CC0-1.0 dedication", permittedUses: ["display", "texture", "testing"], generator: "scripts/demo/artwork.ts" });
      } else r.artwork.front = null;
    }
  }
  for (const l of cat.labels.values()) {
    const h = parseInt(stableHash(l.normalisedName).slice(0, 6), 16);
    const paper = LABEL_PAPERS[h % LABEL_PAPERS.length]!;
    const dark = ["#111111", "#1d4e89", "#c9302c", "#7b2cbf", "#2a9d8f"].includes(paper);
    l.labelStyle = { paper, ink: dark ? "#f4f1ea" : "#141414", motif: MOTIFS[(h >> 4) % MOTIFS.length]! };
  }

  // Recompute crate playable stats now that audio is linked.
  for (const w of pipeline.weeks) {
    const tracks = w.crate.items.flatMap((i) => cat.tracksFor(i.releaseId));
    w.crate.stats.playableTrackCount = tracks.filter((t) => cat.recordings.get(t.recordingId)?.audioAsset).length;
  }

  // Only ship catalogue entities referenced by some evidence (all of them here).
  const out = {
    _comment: "GENERATED by scripts/run-demo-ingestion.ts from fictional demonstration fixtures. Do not edit by hand.",
    origin: "demo",
    scoringVersion: pipeline.weeks[0]?.crate.scoringVersion,
    shops,
    sources: sources.map((s) => {
      const sRuns = runs.filter((r) => r.sourceId === s.id);
      const last = sRuns[sRuns.length - 1];
      const lastOk = [...sRuns].reverse().find((r) => r.status === "ok");
      return {
        ...s,
        operationalStatus: !s.enabled ? "disabled" : sRuns.some((r) => r.status === "error") ? (lastOk ? "degraded" : "failing") : lastOk ? "healthy" : "unknown",
        lastSuccessfulIngestion: lastOk?.startedAt ?? null,
        lastRunStatus: last?.status ?? null,
      };
    }),
    weeks: pipeline.weeks.map((w) => ({
      id: w.week.id,
      startUtc: w.week.startUtc.toISOString(),
      endUtc: w.week.endUtc.toISOString(),
      timezone: w.week.timezone,
      label: formatWeekRange(w.week),
      localStartDate: w.week.localStartDate,
      localEndDate: w.week.localEndDate,
      publicationStatus: "published",
    })),
    crates: pipeline.weeks.map((w) => w.crate),
    scores: pipeline.weeks.flatMap((w) => w.scores),
    classifications: pipeline.weeks.flatMap((w) => w.classifications.map(({ confidence: _confidence, ...c }) => ({ ...c, weekId: w.week.id, label: CLASSIFICATION_LABEL[c.classification] }))),
    playlistCandidates: pipeline.weeks.flatMap((w) => w.playlist),
    artists: [...cat.artists.values()],
    labels: [...cat.labels.values()],
    releases: [...cat.releases.values()],
    recordings: [...cat.recordings.values()],
    tracks: [...cat.tracks.values()],
    genres: GENRES,
    evidence: pipeline.evidence,
    posts: pipeline.posts,
    review: pipeline.review,
    ingestionRuns: runs,
    assets,
    stats: { ...pipeline.stats, itemsRetrieved: items.length },
    log: pipeline.log,
  };
  mkdirSync(path.join(ROOT, "fixtures/generated"), { recursive: true });
  writeFileSync(path.join(ROOT, "fixtures/generated/demo-catalog.json"), JSON.stringify(out));
  console.log(pipeline.log.map((l) => `${l.level}: ${l.message}`).join("\n"));
  console.log({ ...out.stats, releases: out.releases.length, recordings: out.recordings.length, evidence: out.evidence.length, review: out.review.length, playable: out.recordings.filter((r) => r.audioAsset).length });
  for (const w of pipeline.weeks) console.log(w.week.id, w.crate.stats);
  const failed = runs.filter((r) => r.status !== "ok");
  console.log("Non-ok runs:", failed.map((r) => `${r.sourceId}@${r.snapshot}: ${r.status} ${r.error ?? ""}`));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});

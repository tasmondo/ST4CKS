import { afterEach, describe, expect, test } from "vitest";
import { DemoCatalogRepository } from "@/lib/database/demo-repository";
import { createSimulatedExportPort, listingFor, simulatedCandidates, type SimLibrary, type SimRecording } from "@/providers/simulated/music-service";
import { exportPlaylist } from "@/features/playlists/export";
import { matchRecording } from "@/features/matching/confidence";
import { getIntegrationStatus, getSimulation } from "@/lib/config/env";

async function currentCrateRecordings(): Promise<{ weekId: string; recordings: SimRecording[] }> {
  const repo = new DemoCatalogRepository();
  const crate = (await repo.getCurrentCrate())!;
  const cands = await repo.getPlaylistCandidates(crate.week.id);
  const recordings = cands.map((c) => {
    const rel = crate.releases.find((r) => r.id === c.releaseId)!;
    const t = rel.tracks.find((x) => x.recordingId === c.recordingId)!;
    return { recordingId: t.recordingId, title: t.title, version: t.version, artists: t.artists, durationMs: t.durationMs, isrc: t.isrc, releaseTitle: rel.title };
  });
  return { weekId: crate.week.id, recordings };
}

function memoryLibrary() {
  const playlists = new Map<string, { name: string; uris: string[]; snapshot: string }>();
  let seq = 0;
  const lib: SimLibrary = {
    createPlaylist(name) {
      const id = `pl${++seq}`;
      playlists.set(id, { name, uris: [], snapshot: `s${seq}` });
      return { id };
    },
    setTracks(id, tracks) {
      const snapshot = `s${++seq}`;
      playlists.set(id, { ...playlists.get(id)!, uris: tracks.map((t) => t.uri), snapshot });
      return snapshot;
    },
    snapshotOf: (id) => playlists.get(id)?.snapshot ?? null,
  };
  return { lib, playlists, edit: (id: string) => (playlists.get(id)!.snapshot = `s${++seq}`) };
}

describe("simulated music service (demo mode)", () => {
  test("catalogue is deterministic and covers exact, review, other-version and missing listings", async () => {
    const { recordings } = await currentCrateRecordings();
    expect(recordings.length).toBeGreaterThanOrEqual(30);
    const kinds = new Set(recordings.map((r) => listingFor(r.recordingId)));
    expect([...kinds].sort()).toEqual(["duration_off", "exact", "missing", "other_version"]);
    expect(simulatedCandidates(recordings[0]!)).toEqual(simulatedCandidates(recordings[0]!));
    for (const r of recordings) for (const c of simulatedCandidates(r)) expect(c.uri.startsWith("simulated:track:")).toBe(true);
  });

  test("the real matching model never auto-matches a different version or a missing track", async () => {
    const { recordings } = await currentCrateRecordings();
    for (const r of recordings) {
      const m = matchRecording(r, simulatedCandidates(r));
      const kind = listingFor(r.recordingId);
      if (kind === "exact") expect(m.decision).toBe("auto");
      if (kind === "duration_off") expect(m.decision).toBe("review");
      if (kind === "other_version" || kind === "missing") expect(m.decision).toBe("none");
    }
  });

  test("export creates one playlist, re-export is idempotent and a user-edited playlist is never overwritten", async () => {
    const { recordings } = await currentCrateRecordings();
    const { lib, playlists, edit } = memoryLibrary();
    const port = createSimulatedExportPort(recordings, lib);
    const candidates = recordings.map((r) => ({ recordingId: r.recordingId, local: r }));

    const first = await exportPlaylist({ name: "CR4TES — Weekly Digs — test", description: "", candidates, port });
    expect(first.status).toBe("created");
    expect(first.added).toBe(first.matched.length);
    expect(first.needsReview.length).toBeGreaterThan(0);
    expect(first.unmatched.length).toBeGreaterThan(0);
    expect(first.matched.length + first.needsReview.length + first.unmatched.length).toBe(recordings.length);
    expect(playlists.size).toBe(1);
    expect(playlists.get(first.playlistId!)!.uris).toHaveLength(first.added);

    const prior = { playlistId: first.playlistId!, playlistUrl: first.playlistUrl!, snapshotId: first.snapshotId };
    const again = await exportPlaylist({ name: "x", description: "", candidates, port, prior });
    expect(again.status).toBe("already_exported");
    expect(playlists.size).toBe(1);

    edit(first.playlistId!);
    const edited = await exportPlaylist({ name: "x", description: "", candidates, port, prior });
    expect(edited.status).toBe("manually_modified");
    expect(playlists.size).toBe(1);
  });

  test("including review matches adds exactly the reviewed tracks", async () => {
    const { recordings } = await currentCrateRecordings();
    const candidates = recordings.map((r) => ({ recordingId: r.recordingId, local: r }));
    const a = await exportPlaylist({ name: "a", description: "", candidates, port: createSimulatedExportPort(recordings, memoryLibrary().lib) });
    const b = await exportPlaylist({ name: "b", description: "", candidates, port: createSimulatedExportPort(recordings, memoryLibrary().lib), includeReview: true });
    expect(b.added).toBe(a.added + a.needsReview.length);
  });
});

describe("simulation gating", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  test("demo mode enables simulations only for unconfigured services and lists them as simulated", () => {
    delete process.env.CR4TES_MODE;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SPOTIFY_CLIENT_ID;
    expect(getSimulation()).toEqual({ enabled: true, account: true, musicService: true, admin: true });
    const sim = getIntegrationStatus().integrations.find((i) => i.key === "simulation");
    expect(sim?.state).toBe("simulated");
    // Real integrations keep their honest states.
    expect(getIntegrationStatus().integrations.find((i) => i.key === "spotify")?.state).toBe("awaiting_configuration");

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
    expect(getSimulation().account).toBe(false);
  });

  test("live mode never enables any simulation", () => {
    process.env.CR4TES_MODE = "live";
    expect(getSimulation()).toEqual({ enabled: false, account: false, musicService: false, admin: false });
    expect(getIntegrationStatus().integrations.some((i) => i.state === "simulated")).toBe(false);
  });
});

describe("POST /api/demo/ingest", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });
  const call = async (body?: string) => {
    const { POST } = await import("@/app/api/demo/ingest/route");
    return POST(new Request("http://127.0.0.1/api/demo/ingest", { method: "POST", headers: { "content-type": "application/json" }, body }));
  };

  test("is not available in live mode", async () => {
    process.env.CR4TES_MODE = "live";
    expect((await call("{}")).status).toBe(404);
  });

  test("rejects unknown fields", async () => {
    delete process.env.CR4TES_MODE;
    expect((await call(JSON.stringify({ persist: true }))).status).toBe(400);
    expect((await call("not json")).status).toBe(400);
  });

  test("runs the real pipeline over fixtures and honours source toggles without persisting", async () => {
    delete process.env.CR4TES_MODE;
    const base = await (await call("{}")).json();
    expect(base.persisted).toBe(false);
    const target = base.sources.find((s: { ok: number; items: number }) => s.ok > 0 && s.items > 0);
    const off = await (await call(JSON.stringify({ enabledOverrides: { [target.sourceId]: false } }))).json();
    const offSource = off.sources.find((s: { sourceId: string }) => s.sourceId === target.sourceId);
    expect(offSource.ok).toBe(0);
    expect(offSource.items).toBe(0);
    expect(offSource.lastError).toMatch(/disabled/i);
    expect(off.items).toBe(base.items - target.items);
  }, 30_000);
});

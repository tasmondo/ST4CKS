import { describe, expect, test } from "vitest";
import { DemoCatalogRepository } from "@/lib/database/demo-repository";

describe("demo catalogue repository", () => {
  test("playlist candidates are 30–60 ranked tracks that all resolve to crate releases", async () => {
    const repo = new DemoCatalogRepository();
    const archive = await repo.listArchive();
    expect(archive.length).toBeGreaterThanOrEqual(3);
    for (const a of archive) {
      const crate = (await repo.getCrate(a.week.id))!;
      const pcs = await repo.getPlaylistCandidates(a.week.id);
      expect(pcs.length).toBeGreaterThanOrEqual(30);
      expect(pcs.length).toBeLessThanOrEqual(60);
      expect(pcs.map((p) => p.rank)).toEqual([...pcs.map((p) => p.rank)].sort((x, y) => x - y));
      const ids = new Set(crate.releases.flatMap((r) => r.tracks.map((t) => `${r.id}:${t.recordingId}`)));
      for (const p of pcs) expect(ids.has(`${p.releaseId}:${p.recordingId}`)).toBe(true);
      expect(crate.playlistCandidateCount).toBe(pcs.length);
    }
  });
});

describe("live artwork rights", () => {
  test("artwork is displayed only when its permitted uses include display", async () => {
    const { displayableArtwork } = await import("@/lib/database/supabase-repository");
    expect(displayableArtwork({ storage_reference: "a.jpg", permitted_uses: ["display"] })).toBe("a.jpg");
    expect(displayableArtwork({ storage_reference: "a.jpg", permitted_uses: [] })).toBeNull();
    expect(displayableArtwork({ storage_reference: "a.jpg", permitted_uses: null })).toBeNull();
    expect(displayableArtwork(null)).toBeNull();
  });
});

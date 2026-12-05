import { applyMutation, emptyCollection, exportCsv, exportJson, isTrackSaved, queryCollection, releaseStatus } from "@/features/collections/logic";
import { Cr4tesDB, setDB } from "@/lib/offline/db";
import { flushOutbox } from "@/lib/offline/sync";
import { useCollection } from "@/stores/collection";
import { release } from "./fixtures";

describe("collection logic (COL-01…04, COL-07)", () => {
  const r = release("relA", 4);
  it("COL-01 saving one track saves only that track", () => {
    const c = applyMutation(emptyCollection(), { kind: "save_track", release: r, track: r.tracks[1]! });
    expect(Object.keys(c.tracks)).toHaveLength(1);
    expect(isTrackSaved(c, r.id, r.tracks[1]!.recordingId)).toBe(true);
    expect(isTrackSaved(c, r.id, r.tracks[0]!.recordingId)).toBe(false);
    expect(releaseStatus(c, r.id, 4)).toMatchObject({ state: "partial", saved: 1, total: 4, label: "1 of 4 tracks saved" });
    expect(c.releases[r.id]).toBeUndefined();
  });
  it("saving the same track twice is idempotent", () => {
    let c = applyMutation(emptyCollection(), { kind: "save_track", release: r, track: r.tracks[0]! }, "2026-01-01T00:00:00Z");
    c = applyMutation(c, { kind: "save_track", release: r, track: r.tracks[0]! }, "2026-02-01T00:00:00Z");
    expect(Object.keys(c.tracks)).toHaveLength(1);
    expect(Object.values(c.tracks)[0]!.savedAt).toBe("2026-01-01T00:00:00Z");
  });
  it("COL-02 saving a release saves every known track", () => {
    const c = applyMutation(emptyCollection(), { kind: "save_release", release: r });
    expect(Object.keys(c.tracks)).toHaveLength(4);
    expect(releaseStatus(c, r.id, 4).state).toBe("complete");
  });
  it("COL-03 removing one track keeps the others and downgrades to partial", () => {
    let c = applyMutation(emptyCollection(), { kind: "save_release", release: r });
    c = applyMutation(c, { kind: "remove_track", releaseId: r.id, recordingId: r.tracks[2]!.recordingId });
    expect(Object.keys(c.tracks)).toHaveLength(3);
    expect(c.releases[r.id]).toBeUndefined();
    expect(releaseStatus(c, r.id, 4)).toMatchObject({ state: "partial", saved: 3 });
  });
  it("COL-04 removing a release removes its selections but not other releases'", () => {
    const other = release("relB", 2);
    let c = applyMutation(emptyCollection(), { kind: "save_release", release: r });
    c = applyMutation(c, { kind: "save_track", release: other, track: other.tracks[0]! });
    c = applyMutation(c, { kind: "remove_release", releaseId: r.id });
    expect(Object.values(c.tracks).map((t) => t.releaseId)).toEqual(["relB"]);
  });
  it("same recording on two releases is two distinct saves (provenance kept)", () => {
    const b = release("relC", 1, {});
    b.tracks[0]!.recordingId = r.tracks[0]!.recordingId;
    let c = applyMutation(emptyCollection(), { kind: "save_track", release: r, track: r.tracks[0]! });
    c = applyMutation(c, { kind: "save_track", release: b, track: b.tracks[0]! });
    expect(Object.keys(c.tracks)).toHaveLength(2);
  });
  it("COL-07 search, filter and sort return relevant results", () => {
    const a = release("relD", 2, { title: "Basement Pressure", artists: ["Mara Kell"], genres: [{ id: "dub", name: "Dub Techno" }] });
    const b = release("relE", 2, { title: "Café Lights", artists: ["Zed"], label: { name: "Night Owl", style: null } });
    let c = applyMutation(emptyCollection(), { kind: "save_release", release: a }, "2026-01-01T00:00:00Z");
    c = applyMutation(c, { kind: "save_track", release: b, track: b.tracks[0]! }, "2026-01-02T00:00:00Z");
    expect(queryCollection(c, { text: "basement" }).map((x) => x.release.releaseId)).toEqual(["relD"]);
    expect(queryCollection(c, { text: "cafe" }).map((x) => x.release.releaseId)).toEqual(["relE"]);
    expect(queryCollection(c, { text: "mara pressure" })).toHaveLength(1);
    expect(queryCollection(c, { genre: "Dub Techno" })).toHaveLength(1);
    expect(queryCollection(c, { status: "partial" }).map((x) => x.release.releaseId)).toEqual(["relE"]);
    expect(queryCollection(c, { sort: "recent" })[0]!.release.releaseId).toBe("relE");
    expect(queryCollection(c, { sort: "artist" })[0]!.release.releaseId).toBe("relD");
    expect(queryCollection(c, { label: "Night Owl" })).toHaveLength(1);
  });
  it("exports CSV (formula-injection safe) and JSON", () => {
    const evil = release("relF", 1, { title: "=HYPERLINK(\"x\")", artists: ['Quote "Q" Artist'] });
    const c = applyMutation(emptyCollection(), { kind: "save_release", release: evil });
    const csv = exportCsv(c);
    expect(csv.split("\n")[0]).toContain("release_title");
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"Quote ""Q"" Artist"');
    const json = JSON.parse(exportJson(c, { exportedAt: "2026-01-01T00:00:00Z" }));
    expect(json.format).toBe("cr4tes-collection");
    expect(json.releases[0].releaseSaved).toBe(true);
    expect(json.releases[0].tracks).toHaveLength(1);
  });
});

describe("device persistence (COL-05) and offline reconciliation (COL-08)", () => {
  beforeEach(async () => {
    const db = new Cr4tesDB(`test-${Math.random()}`);
    setDB(db);
    useCollection.setState({ data: emptyCollection(), hydrated: false, error: null, syncTarget: "device" });
  });
  it("committed changes survive a reload (re-hydration from IndexedDB)", async () => {
    const r = release("relP", 3);
    await useCollection.getState().mutate({ kind: "save_release", release: r });
    await useCollection.getState().mutate({ kind: "remove_track", releaseId: r.id, recordingId: r.tracks[0]!.recordingId });
    // Simulate a reload: fresh in-memory state, same database.
    useCollection.setState({ data: emptyCollection(), hydrated: false });
    await useCollection.getState().hydrate();
    const c = useCollection.getState().data;
    expect(Object.keys(c.tracks)).toHaveLength(2);
    expect(releaseStatus(c, r.id, 3)).toMatchObject({ state: "partial", saved: 2 });
  });
  it("queued offline mutations replay in order without duplication, and stop at the first failure", async () => {
    const db = new Cr4tesDB(`outbox-${Math.random()}`);
    setDB(db);
    useCollection.setState({ data: emptyCollection(), hydrated: true, syncTarget: "account" });
    const r = release("relQ", 2);
    await useCollection.getState().mutate({ kind: "save_track", release: r, track: r.tracks[0]! });
    await useCollection.getState().mutate({ kind: "save_track", release: r, track: r.tracks[1]! });
    await useCollection.getState().mutate({ kind: "remove_track", releaseId: r.id, recordingId: r.tracks[0]!.recordingId });
    expect(await db.outbox.count()).toBe(3);

    const server = new Map<string, boolean>(); // unique (release, recording) like the DB constraint
    let failNext = true;
    const sink = {
      async apply(op: { kind: string; payload: unknown }) {
        if (failNext && op.kind === "remove_track") {
          failNext = false;
          throw new Error("network");
        }
        const p = op.payload as { releaseId: string; recordingId: string };
        if (op.kind === "save_track") server.set(`${p.releaseId}:${p.recordingId}`, true);
        if (op.kind === "remove_track") server.delete(`${p.releaseId}:${p.recordingId}`);
      },
    };
    const first = await flushOutbox(db, sink);
    expect(first).toMatchObject({ applied: 2, failed: 1, remaining: 1 });
    const second = await flushOutbox(db, sink);
    expect(second).toMatchObject({ applied: 1, remaining: 0 });
    expect([...server.keys()]).toEqual([`relQ:${r.tracks[1]!.recordingId}`]);
    // Replaying the whole history again (e.g. duplicate delivery) is harmless.
    await flushOutbox(db, sink);
    expect(server.size).toBe(1);
  });
});

"use client";
/**
 * Collection store: in-memory state mirrored to IndexedDB. Every mutation is
 * applied optimistically, persisted locally, and — when the user is signed in
 * to a configured CR4TES account — queued in the outbox for server sync.
 */
import { create } from "zustand";
import { applyMutation, emptyCollection, type CollectionData, type Mutation } from "@/features/collections/logic";
import { getDB } from "@/lib/offline/db";

interface CollectionStore {
  data: CollectionData;
  hydrated: boolean;
  error: string | null;
  /**
   * "account": a server-backed collection is active. "simulated": demo mode's
   * simulated account; ops are queued and replayed to a browser-only sink.
   */
  syncTarget: "device" | "account" | "simulated";
  setSyncTarget: (t: "device" | "account" | "simulated") => void;
  /** Writes not yet committed to IndexedDB (UI shows "Saving…" until 0). */
  pendingWrites: number;
  hydrate: () => Promise<void>;
  mutate: (m: Mutation) => Promise<void>;
  clearAll: () => Promise<void>;
}

function opKey(m: Mutation): string {
  switch (m.kind) {
    case "save_track":
      return `save_track:${m.release.id}:${m.track.recordingId}:${Date.now()}`;
    case "remove_track":
      return `remove_track:${m.releaseId}:${m.recordingId}:${Date.now()}`;
    case "save_release":
      return `save_release:${m.release.id}:${Date.now()}`;
    case "remove_release":
      return `remove_release:${m.releaseId}:${Date.now()}`;
  }
}

export async function persistDiff(prev: CollectionData, next: CollectionData) {
  const db = getDB();
  await db.transaction("rw", db.trackSaves, db.releaseSaves, async () => {
    const addT = Object.values(next.tracks).filter((t) => !prev.tracks[t.key]);
    const delT = Object.keys(prev.tracks).filter((k) => !next.tracks[k]);
    const addR = Object.values(next.releases).filter((r) => !prev.releases[r.releaseId]);
    const delR = Object.keys(prev.releases).filter((k) => !next.releases[k]);
    if (addT.length) await db.trackSaves.bulkPut(addT);
    if (delT.length) await db.trackSaves.bulkDelete(delT);
    if (addR.length) await db.releaseSaves.bulkPut(addR);
    if (delR.length) await db.releaseSaves.bulkDelete(delR);
  });
}

let hydration: Promise<void> | null = null;

export const useCollection = create<CollectionStore>()((set, get) => ({
  data: emptyCollection(),
  hydrated: false,
  error: null,
  syncTarget: "device",
  pendingWrites: 0,
  setSyncTarget: (t) => set({ syncTarget: t }),
  hydrate: () => {
    if (get().hydrated) return Promise.resolve();
    // Single-flight: concurrent callers share one load, so a late read can never
    // overwrite changes made after the first load completed.
    hydration ??= (async () => {
      try {
        const db = getDB();
        const [tracks, releases] = await Promise.all([db.trackSaves.toArray(), db.releaseSaves.toArray()]);
        set({
          data: { tracks: Object.fromEntries(tracks.map((t) => [t.key, t])), releases: Object.fromEntries(releases.map((r) => [r.releaseId, r])) },
          hydrated: true,
          error: null,
        });
      } catch {
        set({ hydrated: true, error: "Your collection could not be loaded from this device's storage. Saving may not persist (private browsing can block storage)." });
      } finally {
        hydration = null;
      }
    })();
    return hydration;
  },
  mutate: async (m) => {
    await get().hydrate(); // never apply a change on top of a not-yet-loaded collection
    const prev = get().data;
    const next = applyMutation(prev, m);
    set((st) => ({ data: next, pendingWrites: st.pendingWrites + 1 }));
    try {
      await persistDiff(prev, next);
      if (get().syncTarget !== "device") {
        const payload = m.kind === "save_track" ? { releaseId: m.release.id, recordingId: m.track.recordingId, releaseTrackId: m.track.id } : m.kind === "save_release" ? { releaseId: m.release.id } : m;
        await getDB().outbox.add({ opKey: opKey(m), kind: m.kind, payload, createdAt: new Date().toISOString(), attempts: 0 });
      }
      set((st) => ({ error: null, pendingWrites: st.pendingWrites - 1 }));
    } catch {
      // Roll back the optimistic change so the UI never claims a save that failed.
      set((st) => ({ data: prev, pendingWrites: st.pendingWrites - 1, error: "That change could not be saved on this device. Please try again." }));
    }
  },
  clearAll: async () => {
    const db = getDB();
    await db.transaction("rw", db.trackSaves, db.releaseSaves, async () => {
      await db.trackSaves.clear();
      await db.releaseSaves.clear();
    });
    set({ data: emptyCollection() });
  },
}));

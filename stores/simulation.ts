"use client";
/**
 * Demo-mode simulation state. Everything here lives only in this browser's
 * localStorage: a demo account, a simulated cloud-sync log, a simulated
 * music-service connection with its playlists, and admin decisions. Nothing
 * is sent to any external service. Only rendered when the server reports the
 * simulation as enabled (demo mode, see `getSimulation()`).
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface SimAccount {
  displayName: string;
  email: string;
  signedInAt: string;
}

export interface SimSyncOp {
  opKey: string;
  kind: string;
  at: string;
}

export interface SimPlaylistTrack {
  uri: string;
  name: string;
  artists: string[];
}

export interface SimPlaylist {
  id: string;
  name: string;
  description: string;
  weekId: string;
  tracks: SimPlaylistTrack[];
  snapshotId: string;
  createdAt: string;
  editedAt: string | null;
}

export interface SimExportRecord {
  playlistId: string;
  playlistUrl: string;
  snapshotId: string | null;
}

export interface SimRun {
  id: string;
  at: string;
  sources: number;
  ok: number;
  skipped: number;
  failed: number;
  items: number;
  overrides: Record<string, boolean>;
  crates: Array<{ weekId: string; releases: number }>;
}

export interface SimPublish {
  weekId: string;
  version: number;
  releaseCount: number;
  at: string;
}

export interface SimulationState {
  account: SimAccount | null;
  sync: { applied: number; importedOnSignIn: number; recent: SimSyncOp[] };
  music: { connected: boolean; connectedAt: string | null; displayName: string | null };
  playlists: SimPlaylist[];
  exports: Record<string, SimExportRecord>;
  admin: {
    review: Record<string, "approved" | "dismissed">;
    sources: Record<string, boolean>;
    runs: SimRun[];
    publishes: SimPublish[];
  };
  /** Increments on every snapshot-changing write, so ids stay unique and deterministic per browser. */
  seq: number;

  signIn(displayName: string, email: string, imported: number): void;
  signOut(): void;
  recordSync(ops: SimSyncOp[]): void;
  connectMusic(displayName: string): void;
  disconnectMusic(): void;
  createPlaylist(p: { name: string; description: string; weekId: string }): SimPlaylist;
  setPlaylistTracks(id: string, tracks: SimPlaylistTrack[]): string;
  /** Simulates the user editing the playlist in the music service (removes the last track). */
  editPlaylist(id: string): void;
  deletePlaylist(id: string): void;
  recordExport(weekId: string, rec: SimExportRecord): void;
  setReview(id: string, decision: "approved" | "dismissed" | null): void;
  setSourceEnabled(id: string, enabled: boolean | null): void;
  addRun(run: SimRun): void;
  publish(weekId: string, releaseCount: number): SimPublish;
  reset(): void;
}

const initial = () => ({
  account: null,
  sync: { applied: 0, importedOnSignIn: 0, recent: [] },
  music: { connected: false, connectedAt: null, displayName: null },
  playlists: [],
  exports: {},
  admin: { review: {}, sources: {}, runs: [], publishes: [] },
  seq: 0,
});

export const SIMULATION_STORAGE_KEY = "cr4tes.simulation";

export const useSimulation = create<SimulationState>()(
  persist(
    (set, get) => ({
      ...initial(),
      signIn: (displayName, email, imported) =>
        set({ account: { displayName: displayName.trim() || "Demo listener", email: email.trim(), signedInAt: new Date().toISOString() }, sync: { applied: 0, importedOnSignIn: imported, recent: [] } }),
      signOut: () => set({ account: null }),
      recordSync: (ops) => set((s) => ({ sync: { ...s.sync, applied: s.sync.applied + ops.length, recent: [...ops.reverse(), ...s.sync.recent].slice(0, 20) } })),
      connectMusic: (displayName) => set({ music: { connected: true, connectedAt: new Date().toISOString(), displayName } }),
      disconnectMusic: () => set({ music: { connected: false, connectedAt: null, displayName: null } }),
      createPlaylist: ({ name, description, weekId }) => {
        const seq = get().seq + 1;
        const pl: SimPlaylist = { id: `simpl${seq.toString().padStart(4, "0")}`, name, description, weekId, tracks: [], snapshotId: `snap-${seq}`, createdAt: new Date().toISOString(), editedAt: null };
        set((s) => ({ seq, playlists: [pl, ...s.playlists] }));
        return pl;
      },
      setPlaylistTracks: (id, tracks) => {
        const seq = get().seq + 1;
        const snapshotId = `snap-${seq}`;
        set((s) => ({ seq, playlists: s.playlists.map((p) => (p.id === id ? { ...p, tracks, snapshotId } : p)) }));
        return snapshotId;
      },
      editPlaylist: (id) => {
        const seq = get().seq + 1;
        set((s) => ({ seq, playlists: s.playlists.map((p) => (p.id === id ? { ...p, tracks: p.tracks.slice(0, -1), snapshotId: `snap-${seq}`, editedAt: new Date().toISOString() } : p)) }));
      },
      deletePlaylist: (id) =>
        set((s) => ({
          playlists: s.playlists.filter((p) => p.id !== id),
          exports: Object.fromEntries(Object.entries(s.exports).filter(([, e]) => e.playlistId !== id)),
        })),
      recordExport: (weekId, rec) => set((s) => ({ exports: { ...s.exports, [weekId]: rec } })),
      setReview: (id, decision) =>
        set((s) => {
          const review = { ...s.admin.review };
          if (decision) review[id] = decision;
          else delete review[id];
          return { admin: { ...s.admin, review } };
        }),
      setSourceEnabled: (id, enabled) =>
        set((s) => {
          const sources = { ...s.admin.sources };
          if (enabled === null) delete sources[id];
          else sources[id] = enabled;
          return { admin: { ...s.admin, sources } };
        }),
      addRun: (run) => set((s) => ({ admin: { ...s.admin, runs: [run, ...s.admin.runs].slice(0, 20) } })),
      publish: (weekId, releaseCount) => {
        const version = get().admin.publishes.filter((p) => p.weekId === weekId).length + 2; // v1 is the fixture's published version
        const rec: SimPublish = { weekId, version, releaseCount, at: new Date().toISOString() };
        set((s) => ({ admin: { ...s.admin, publishes: [rec, ...s.admin.publishes] } }));
        return rec;
      },
      reset: () => set(initial()),
    }),
    // Rehydrated after mount by SimulationBridge, so server and first client render match.
    { name: SIMULATION_STORAGE_KEY, version: 1, storage: createJSONStorage(() => localStorage), skipHydration: true },
  ),
);

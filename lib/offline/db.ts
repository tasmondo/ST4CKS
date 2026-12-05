/**
 * IndexedDB (Dexie) storage for device-local data: demo-mode collections,
 * cached crate payloads for offline browsing, and the offline mutation queue
 * used to sync authenticated collections once connectivity returns.
 */
import Dexie, { type Table } from "dexie";
import type { ReleaseSave, TrackSave } from "@/features/collections/logic";

export interface QueuedMutation {
  id?: number;
  /** Idempotency key so replays never duplicate a save. */
  opKey: string;
  kind: "save_track" | "remove_track" | "save_release" | "remove_release";
  payload: unknown;
  createdAt: string;
  attempts: number;
  lastError?: string | null;
}

export interface CachedCrate {
  weekId: string;
  payload: unknown;
  cachedAt: string;
}

export class Cr4tesDB extends Dexie {
  trackSaves!: Table<TrackSave, string>;
  releaseSaves!: Table<ReleaseSave, string>;
  outbox!: Table<QueuedMutation, number>;
  crates!: Table<CachedCrate, string>;

  constructor(name = "cr4tes") {
    super(name);
    this.version(1).stores({
      trackSaves: "key, releaseId, recordingId, savedAt",
      releaseSaves: "releaseId, savedAt",
      outbox: "++id, &opKey, createdAt",
      crates: "weekId, cachedAt",
    });
  }
}

let db: Cr4tesDB | null = null;
export function getDB(): Cr4tesDB {
  if (!db) db = new Cr4tesDB();
  return db;
}
/** Test hook. */
export function setDB(next: Cr4tesDB | null) {
  db = next;
}

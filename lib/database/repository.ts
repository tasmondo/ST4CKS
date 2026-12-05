import type { ArchiveEntry, CrateView, ReleaseView, ShopRef } from "@/types/view";

/** Read-side catalogue repository. Demo and live implementations share this contract. */
export interface CatalogRepository {
  readonly origin: "demo" | "live";
  listArchive(): Promise<ArchiveEntry[]>;
  getCurrentCrate(): Promise<CrateView | null>;
  getCrate(weekId: string): Promise<CrateView | null>;
  getRelease(id: string): Promise<ReleaseView | null>;
  /** Ranked weekly playlist candidates (30–60 tracks, ≤2 per release, ≤3 per artist), in playlist order. */
  getPlaylistCandidates(weekId: string): Promise<Array<{ recordingId: string; releaseId: string; rank: number }>>;
  listShops(): Promise<Array<ShopRef & { specialisms: string[]; independence: string; blurb?: string }>>;
}

export class RepositoryUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RepositoryUnavailableError";
  }
}

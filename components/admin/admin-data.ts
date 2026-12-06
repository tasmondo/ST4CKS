/** Data for the admin screens (no React, so server code and build scripts can import it). */
import type { DemoCatalog } from "@/lib/database/demo-catalog";

export type AdminCatalog = Pick<DemoCatalog, "shops" | "sources" | "releases" | "artists" | "ingestionRuns" | "review" | "stats" | "log" | "weeks" | "scores" | "playlistCandidates" | "crates">;

export interface AdminData {
  catalog: AdminCatalog;
  duplicates: { postsSkipped: number; cases: Array<{ kind: string; titles: string[]; reason: string }> };
  integrations: Array<{ key: string; name: string; state: string; detail: string }>;
}

export function pickAdminCatalog(c: DemoCatalog): AdminCatalog {
  const { shops, sources, releases, artists, ingestionRuns, review, stats, log, weeks, scores, playlistCandidates, crates } = c;
  return { shops, sources, releases, artists, ingestionRuns, review, stats, log, weeks, scores, playlistCandidates, crates };
}

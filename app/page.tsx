import { getCatalogRepository } from "@/lib/database";
import { CrateWorkspace } from "@/components/discover/CrateWorkspace";
import { EmptyState } from "@/components/ui/EmptyState";
import type { ArchiveEntry, CrateView } from "@/types/view";
import { getSimulation } from "@/lib/config/env";

export const dynamic = "force-dynamic";

type Candidates = Array<{ recordingId: string; releaseId: string }> | null;

async function load(): Promise<{ ok: true; crate: CrateView | null; archive: ArchiveEntry[]; candidates: Candidates } | { ok: false; message: string }> {
  const repo = getCatalogRepository();
  try {
    const [crate, archive] = await Promise.all([repo.getCurrentCrate(), repo.listArchive()]);
    const candidates = crate && getSimulation().musicService ? await repo.getPlaylistCandidates(crate.week.id) : null;
    return { ok: true, crate, archive, candidates };
  } catch (e) {
    return { ok: false, message: e instanceof Error && e.name === "RepositoryUnavailableError" ? e.message : "The catalogue could not be loaded. Please try again shortly." };
  }
}

export default async function DiscoverPage() {
  const res = await load();
  if (!res.ok) return <EmptyState title="Crates are unavailable" body={res.message} />;
  const { crate, archive, candidates } = res;
  if (!crate) return <EmptyState title="No crate published yet" body="The weekly crate is published every Monday at 09:00 UK time once enough shop recommendations have been collected." />;
  const prev = archive.find((a) => a.week.startUtc < crate.week.startUtc);
  return <CrateWorkspace crate={crate} prevWeek={prev?.week.id ?? null} nextWeek={null} isCurrent simulatedExport={candidates} />;
}

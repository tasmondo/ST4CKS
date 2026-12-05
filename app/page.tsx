import { getCatalogRepository } from "@/lib/database";
import { CrateWorkspace } from "@/components/discover/CrateWorkspace";
import { EmptyState } from "@/components/ui/EmptyState";
import type { ArchiveEntry, CrateView } from "@/types/view";

export const dynamic = "force-dynamic";

async function load(): Promise<{ ok: true; crate: CrateView | null; archive: ArchiveEntry[] } | { ok: false; message: string }> {
  const repo = getCatalogRepository();
  try {
    const [crate, archive] = await Promise.all([repo.getCurrentCrate(), repo.listArchive()]);
    return { ok: true, crate, archive };
  } catch (e) {
    return { ok: false, message: e instanceof Error && e.name === "RepositoryUnavailableError" ? e.message : "The catalogue could not be loaded. Please try again shortly." };
  }
}

export default async function DiscoverPage() {
  const res = await load();
  if (!res.ok) return <EmptyState title="Crates are unavailable" body={res.message} />;
  const { crate, archive } = res;
  if (!crate) return <EmptyState title="No crate published yet" body="The weekly crate is published every Monday at 09:00 UK time once enough shop recommendations have been collected." />;
  const prev = archive.find((a) => a.week.startUtc < crate.week.startUtc);
  return <CrateWorkspace crate={crate} prevWeek={prev?.week.id ?? null} nextWeek={null} isCurrent />;
}

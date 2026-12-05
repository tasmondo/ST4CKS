import { getCatalogRepository } from "@/lib/database";
import { CrateWorkspace } from "@/components/discover/CrateWorkspace";
import { EmptyState } from "@/components/ui/EmptyState";

export const dynamic = "force-dynamic";

export default async function DiscoverPage() {
  const repo = getCatalogRepository();
  try {
    const [crate, archive] = await Promise.all([repo.getCurrentCrate(), repo.listArchive()]);
    if (!crate) return <EmptyState title="No crate published yet" body="The weekly crate is published every Monday at 09:00 UK time once enough shop recommendations have been collected." />;
    const prev = archive.find((a) => a.week.startUtc < crate.week.startUtc);
    return <CrateWorkspace crate={crate} prevWeek={prev?.week.id ?? null} nextWeek={null} isCurrent />;
  } catch (e) {
    return <EmptyState title="Crates are unavailable" body={e instanceof Error && e.name === "RepositoryUnavailableError" ? e.message : "The catalogue could not be loaded. Please try again shortly."} />;
  }
}

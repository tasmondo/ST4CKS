import { notFound } from "next/navigation";
import { getCatalogRepository } from "@/lib/database";
import { CrateWorkspace } from "@/components/discover/CrateWorkspace";
import { getSimulation } from "@/lib/config/env";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ week: string }> }) {
  const { week } = await params;
  return { title: `Crate ${week}` };
}

export default async function WeekCratePage({ params }: { params: Promise<{ week: string }> }) {
  const { week } = await params;
  if (!/^\d{4}-W\d{2}$/.test(week)) notFound();
  const repo = getCatalogRepository();
  const [crate, archive] = await Promise.all([repo.getCrate(week), repo.listArchive()]);
  if (!crate) notFound();
  const candidates = getSimulation().musicService ? await repo.getPlaylistCandidates(crate.week.id) : null;
  const sorted = [...archive].sort((a, b) => a.week.startUtc.localeCompare(b.week.startUtc));
  const i = sorted.findIndex((a) => a.week.id === week);
  const prev = sorted[i - 1]?.week.id ?? null;
  const nextEntry = sorted[i + 1];
  const next = nextEntry ? (nextEntry.isCurrent ? "current" : nextEntry.week.id) : null;
  return <CrateWorkspace crate={crate} prevWeek={prev} nextWeek={next} isCurrent={!!sorted[i]?.isCurrent} simulatedExport={candidates} />;
}

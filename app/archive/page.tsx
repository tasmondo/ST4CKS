import { getCatalogRepository } from "@/lib/database";
import { ArchiveList } from "@/components/archive/ArchiveList";

export const dynamic = "force-dynamic";
export const metadata = { title: "Archive" };

export default async function ArchivePage() {
  const archive = await getCatalogRepository().listArchive();
  return <ArchiveList archive={archive} />;
}

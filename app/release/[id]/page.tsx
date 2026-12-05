import { notFound } from "next/navigation";
import Link from "next/link";
import { getCatalogRepository } from "@/lib/database";
import { ReleaseDetails } from "@/components/release/ReleaseDetails";
import { DeckPanel } from "@/components/deck/DeckPanel";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getCatalogRepository().getRelease(id);
  return { title: r ? `${r.artists.join(" & ")} – ${r.title}` : "Release" };
}

export default async function ReleasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9_-]{1,64}$/i.test(id)) notFound();
  const r = await getCatalogRepository().getRelease(id);
  if (!r) notFound();
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-muted">
        <Link href={r.crate ? `/crates/${r.crate.weekId}` : "/"} className="hover:text-sleeve">
          ← {r.crate ? `Crate ${r.crate.weekId}` : "Discover"}
        </Link>
      </nav>
      <ReleaseDetails release={r} headingLevel={1} showPageLink={false} />
      <div className="max-w-xl">
        <DeckPanel compact />
      </div>
    </div>
  );
}

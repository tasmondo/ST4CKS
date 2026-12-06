import { notFound } from "next/navigation";
import { getCatalogRepository } from "@/lib/database";
import { ReleasePage } from "@/components/release/ReleasePage";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getCatalogRepository().getRelease(id);
  return { title: r ? `${r.artists.join(" & ")} – ${r.title}` : "Release" };
}

export default async function ReleaseRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9_-]{1,64}$/i.test(id)) notFound();
  const r = await getCatalogRepository().getRelease(id);
  if (!r) notFound();
  return <ReleasePage release={r} />;
}

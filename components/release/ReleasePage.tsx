import Link from "next/link";
import type { ReleaseView } from "@/types/view";
import { ReleaseDetails } from "@/components/release/ReleaseDetails";
import { DeckPanel } from "@/components/deck/DeckPanel";

export function ReleasePage({ release: r }: { release: ReleaseView }) {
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

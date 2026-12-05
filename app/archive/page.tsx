import Link from "next/link";
import { getCatalogRepository } from "@/lib/database";
import { formatWeekRangeLabel } from "@/lib/format/weeks";

export const dynamic = "force-dynamic";
export const metadata = { title: "Archive" };

export default async function ArchivePage() {
  const archive = await getCatalogRepository().listArchive();
  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight">Crate archive</h1>
      <p className="mt-1 text-ink-muted">Every published weekly crate (Monday–Sunday, UK time). Published crates are never altered.</p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="archive-list">
        {archive.map((a) => (
          <li key={a.week.id}>
            <Link href={a.isCurrent ? "/" : `/crates/${a.week.id}`} className="bench group block rounded-xl p-4 transition-colors hover:border-[#4a4e52]">
              <div className="relative h-36">
                {a.covers.map((c, i) => (
                  <div key={i} className="absolute top-0 h-32 w-32 overflow-hidden rounded-sm shadow-[0_10px_20px_-8px_#000] transition-transform group-hover:-translate-y-1" style={{ left: `${i * 14}%`, transform: `rotate(${(i - 2) * 3}deg)`, zIndex: 10 - i }}>
                    {c ? <img src={c} alt="" className="h-full w-full object-cover" /> : <div className="generic-sleeve h-full w-full" />}
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-baseline justify-between">
                <span className="font-medium text-sleeve">{formatWeekRangeLabel(a.week)}</span>
                {a.isCurrent && <span className="tag text-amber">Current</span>}
              </div>
              <div className="text-sm text-ink-muted">
                {a.stats.releaseCount} releases · {a.stats.shopCount} shops · {a.week.id}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

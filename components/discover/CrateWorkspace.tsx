"use client";
/**
 * Discover workspace: weekly crate + deck + inspector. Filtering keeps a
 * separate browse position per filter combination; inspection never resets
 * the crate position (positions live in the crate store).
 */
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import type { CrateView, ReleaseView } from "@/types/view";
import { Crate } from "@/components/crate/Crate";
import { Turntable } from "@/components/turntable/Turntable";
import { DeckPanel } from "@/components/deck/DeckPanel";
import { ReleaseInspector } from "@/components/release/ReleaseInspector";
import { formatDate } from "@/lib/format";
import { SimExportDialog, type SimCandidate } from "@/components/simulation/SimExportDialog";

interface Props {
  crate: CrateView;
  prevWeek: string | null;
  nextWeek: string | null;
  isCurrent: boolean;
  /** Demo mode only: playlist candidates for the simulated export (null when the simulation is off). */
  simulatedExport?: SimCandidate[] | null;
}

export function CrateWorkspace({ crate, prevWeek, nextWeek, isCurrent, simulatedExport = null }: Props) {
  const [genre, setGenre] = useState<string>("");
  const [shop, setShop] = useState<string>("");
  const [inspecting, setInspecting] = useState<ReleaseView | null>(null);

  const genres = useMemo(() => {
    const m = new Map<string, { id: string; name: string; n: number }>();
    for (const r of crate.releases) for (const g of r.genres) m.set(g.id, { ...g, n: (m.get(g.id)?.n ?? 0) + 1 });
    return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }, [crate.releases]);

  const releases = useMemo(
    () => crate.releases.filter((r) => (!genre || r.genres.some((g) => g.id === genre)) && (!shop || r.recommendations.some((x) => x.shop.id === shop))),
    [crate.releases, genre, shop],
  );
  const crateKey = `${crate.week.id}|${genre}|${shop}`;
  const onInspect = useCallback((r: ReleaseView) => setInspecting(r), []);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="tag text-amber">{isCurrent ? "This week’s crate" : "Archived crate"}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-sleeve md:text-4xl" data-testid="week-label">
            {crate.week.label}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {crate.stats.releaseCount} new releases · {crate.stats.trackCount} tracks · recommended by {crate.stats.shopCount} independent shops ·{" "}
            <span suppressHydrationWarning>{new Date(crate.publishedAt).getTime() > Date.now() ? `scheduled publication ${formatDate(crate.publishedAt)}` : `published ${formatDate(crate.publishedAt)}`}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {simulatedExport && <SimExportDialog crate={crate} candidates={simulatedExport} />}
          <nav aria-label="Week navigation" className="flex gap-2">
            {prevWeek ? (
              <Link className="btn btn-sm" href={`/crates/${prevWeek}`} data-testid="prev-week">
                ← Previous week
              </Link>
            ) : (
              <span className="btn btn-sm opacity-40" aria-disabled="true">← Previous week</span>
            )}
            {nextWeek ? (
              <Link className="btn btn-sm" href={nextWeek === "current" ? "/" : `/crates/${nextWeek}`} data-testid="next-week">
                Next week →
              </Link>
            ) : null}
            <Link className="btn btn-sm btn-ghost" href="/archive">
              Archive
            </Link>
          </nav>
        </div>
      </header>

      {crate.origin === "demo" && (
        <p className="rounded-md border border-[#4a3a2e] bg-[#1e1814] px-3 py-2 text-xs text-[#e6c9b4]" role="note">
          Demonstration crate: every shop, label, artist and release here is fictional, processed through the real CR4TES discovery pipeline. Audio is original synthesised material.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Filter the crate">
        <label className="flex items-center gap-2 text-sm text-ink-muted">
          Genre
          <select value={genre} onChange={(e) => setGenre(e.target.value)} className="btn btn-sm min-w-[150px] appearance-auto" data-testid="filter-genre">
            <option value="">All genres</option>
            {genres.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.n})
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-ink-muted">
          Shop
          <select value={shop} onChange={(e) => setShop(e.target.value)} className="btn btn-sm min-w-[150px] appearance-auto" data-testid="filter-shop">
            <option value="">All shops</option>
            {crate.shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {(genre || shop) && (
          <button type="button" className="btn btn-sm btn-ghost text-ink-muted" onClick={() => (setGenre(""), setShop(""))}>
            Clear filters
          </button>
        )}
        <span className="ml-auto text-sm text-alloy" aria-live="polite">
          {releases.length} of {crate.releases.length} records
        </span>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <Crate
          crateKey={crateKey}
          releases={releases}
          onInspect={onInspect}
          label={`Crate for ${crate.week.label}`}
          emptyMessage={
            <span>
              No records match these filters.{" "}
              <button type="button" className="underline" onClick={() => (setGenre(""), setShop(""))}>
                Clear filters
              </button>
            </span>
          }
        />
        <section aria-label="Turntable" className="flex flex-col gap-3">
          <Turntable />
          <DeckPanel />
        </section>
      </div>

      <ReleaseInspector release={inspecting} onClose={() => setInspecting(null)} />
    </div>
  );
}

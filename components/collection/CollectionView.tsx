"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useCollection } from "@/stores/collection";
import { exportCsv, exportJson, queryCollection, type SortKey } from "@/features/collections/logic";
import { formatDuration } from "@/lib/format";
import { Icon } from "@/components/shell/Icon";

function download(name: string, mime: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CollectionView() {
  const { data, hydrated, error, mutate, syncTarget } = useCollection();
  const saving = useCollection((s) => s.pendingWrites > 0);
  const [text, setText] = useState("");
  const [genre, setGenre] = useState("");
  const [status, setStatus] = useState<"all" | "complete" | "partial">("all");
  const [sort, setSort] = useState<SortKey>("recent");
  const all = useMemo(() => queryCollection(data), [data]);
  const rows = useMemo(() => queryCollection(data, { text, genre: genre || null, status, sort }), [data, text, genre, status, sort]);
  const genres = useMemo(() => [...new Set(all.flatMap((r) => r.release.genres))].sort(), [all]);
  const trackCount = Object.keys(data.tracks).length;
  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Collection</h1>
          <p className="text-sm text-ink-muted" data-testid="collection-summary" data-saving={saving ? "true" : "false"}>
            {all.length} records · {trackCount} tracks · stored {syncTarget === "account" ? "in your CR4TES account" : syncTarget === "simulated" ? "on this device and synced to your demo account (simulated)" : "on this device"}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-sm" disabled={!trackCount} onClick={() => download(`cr4tes-collection-${stamp}.csv`, "text/csv;charset=utf-8", exportCsv(data))} data-testid="export-csv">
            <Icon name="download" className="h-4 w-4" /> CSV
          </button>
          <button type="button" className="btn btn-sm" disabled={!trackCount} onClick={() => download(`cr4tes-collection-${stamp}.json`, "application/json", exportJson(data))} data-testid="export-json">
            <Icon name="download" className="h-4 w-4" /> JSON
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-[#7a3b2a] bg-[#2a1712] p-3 text-sm text-[#f3c3ae]">
          {error}
        </p>
      )}
      {syncTarget === "device" && (
        <p className="text-xs text-alloy">Device collections live in this browser&rsquo;s storage. Clearing site data removes them — export a copy, or sign in once accounts are configured.</p>
      )}

      <div className="flex flex-wrap items-center gap-3" role="search">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search collection</span>
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-alloy" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search artist, title, label, catalogue no." className="h-11 w-full rounded-lg border border-[#3a3e41] bg-[#18191a] pl-9 pr-3 text-sm text-sleeve placeholder:text-alloy" data-testid="collection-search" />
        </label>
        <label className="text-sm text-ink-muted">
          <span className="sr-only">Genre</span>
          <select value={genre} onChange={(e) => setGenre(e.target.value)} className="btn btn-sm appearance-auto">
            <option value="">All genres</option>
            {genres.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="text-sm text-ink-muted">
          <span className="sr-only">Save status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="btn btn-sm appearance-auto" data-testid="collection-status-filter">
            <option value="all">Whole & partial</option>
            <option value="complete">Whole records</option>
            <option value="partial">Partial saves</option>
          </select>
        </label>
        <label className="text-sm text-ink-muted">
          <span className="sr-only">Sort by</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="btn btn-sm appearance-auto" data-testid="collection-sort">
            <option value="recent">Recently saved</option>
            <option value="artist">Artist</option>
            <option value="title">Title</option>
            <option value="label">Label</option>
            <option value="release_date">Release date</option>
          </select>
        </label>
      </div>

      {!hydrated ? (
        <p className="text-ink-muted">Loading your collection…</p>
      ) : all.length === 0 ? (
        <div className="bench rounded-xl p-8 text-center">
          <p className="text-lg text-sleeve">Your collection is empty.</p>
          <p className="mt-1 text-ink-muted">Save a whole record, or just the tracks you want, from any crate.</p>
          <Link href="/" className="btn btn-amber mt-4">
            Dig through this week&rsquo;s crate
          </Link>
        </div>
      ) : rows.length === 0 ? (
        <p className="text-ink-muted">No saved records match.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="collection-list">
          {rows.map((r) => (
            <li key={r.release.releaseId} className="bench flex gap-4 rounded-xl p-3" data-testid="collection-row">
              <Link href={`/release/${r.release.releaseId}`} className="shrink-0">
                {r.release.artwork ? <img src={r.release.artwork} alt="" className="h-24 w-24 rounded-sm object-cover shadow-md" /> : <div className="generic-sleeve h-24 w-24 rounded-sm" />}
              </Link>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/release/${r.release.releaseId}`} className="block truncate font-medium text-sleeve hover:underline">
                      {r.release.title}
                    </Link>
                    <div className="truncate text-sm text-ink-muted">
                      {r.release.artists.join(" & ")} · {r.release.label ?? "Unknown label"}
                    </div>
                  </div>
                  <span className={`tag shrink-0 rounded px-1.5 py-0.5 ${r.status.state === "complete" ? "bg-[#23302a] text-status" : "bg-[#33261d] text-amber"}`} data-testid="collection-status">
                    {r.status.state === "complete" ? "Whole record" : `${r.status.saved} of ${r.status.total}`}
                  </span>
                </div>
                <ul className="mt-2 space-y-0.5 text-xs text-ink-muted">
                  {r.tracks.slice(0, 4).map((t) => (
                    <li key={t.key} className="flex items-center gap-2">
                      <span className="w-6 font-mono text-alloy">{t.position}</span>
                      <span className="min-w-0 flex-1 truncate">{t.title}</span>
                      <span className="font-mono">{formatDuration(t.durationMs)}</span>
                      <button type="button" className="rounded px-1 text-alloy hover:text-sleeve" onClick={() => void mutate({ kind: "remove_track", releaseId: t.releaseId, recordingId: t.recordingId })} aria-label={`Remove ${t.title}`}>
                        <Icon name="close" className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                  {r.tracks.length > 4 && <li className="pl-8">+{r.tracks.length - 4} more</li>}
                </ul>
                <button type="button" className="mt-2 text-xs text-alloy underline-offset-2 hover:text-sleeve hover:underline" onClick={() => void mutate({ kind: "remove_release", releaseId: r.release.releaseId })}>
                  Remove record from collection
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

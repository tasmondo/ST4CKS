"use client";
/** Record inspection: sleeve front/back, metadata, tracklist (load/play/save), shop recommendations. */
import Link from "next/link";
import { useState } from "react";
import type { ReleaseView, TrackView } from "@/types/view";
import { usePlayback } from "@/stores/playback";
import { loadTrack, play, togglePlay } from "@/lib/playback/engine";
import { artistLine, formatDate, formatDuration, RECOMMENDATION_LABEL, SOURCE_LABEL } from "@/lib/format";
import { Icon } from "@/components/shell/Icon";
import { GenericSleeve } from "@/components/crate/GenericSleeve";
import { SaveReleaseButton, SaveTrackButton } from "./SaveButtons";

export function SleeveFlip({ release }: { release: ReleaseView }) {
  const [back, setBack] = useState(false);
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative aspect-square w-full max-w-[420px] [perspective:1200px]">
        <div className="relative h-full w-full transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none" style={{ transform: back ? "rotateY(180deg)" : "none" }} data-testid="sleeve-flip" data-side={back ? "back" : "front"}>
          <div className="absolute inset-0 overflow-hidden rounded-[3px] shadow-[0_24px_40px_-18px_#000,0_2px_6px_#000] [backface-visibility:hidden]">
            {release.artwork.front ? <img src={release.artwork.front} alt={`Front sleeve: ${artistLine(release.artists)} – ${release.title}`} className="h-full w-full object-cover" /> : <GenericSleeve release={release} />}
            <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,#ffffff18_0%,transparent_35%,transparent_70%,#00000030_100%)]" />
          </div>
          <div className="absolute inset-0 overflow-hidden rounded-[3px] bg-[#e7e3d8] shadow-[0_24px_40px_-18px_#000] [backface-visibility:hidden] [transform:rotateY(180deg)]">
            {release.artwork.back ? (
              <img src={release.artwork.back} alt={`Back sleeve: ${release.title}`} className="h-full w-full object-cover" />
            ) : (
              <div className="p-6 font-mono text-xs text-black/70">
                <div className="font-sans text-sm font-semibold">{release.label?.name}</div>
                <div>{release.catalogueNumber}</div>
                <ol className="mt-4 space-y-1">
                  {release.tracks.map((t) => (
                    <li key={t.id}>
                      {t.position} {t.title}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      </div>
      <button type="button" className="btn btn-sm btn-ghost text-ink-muted" onClick={() => setBack((b) => !b)} aria-pressed={back} data-testid="flip-sleeve">
        <Icon name="flip" className="h-4 w-4" /> {back ? "Show front" : "Flip to back"}
      </button>
    </div>
  );
}

function TrackRow({ release, track }: { release: ReleaseView; track: TrackView }) {
  const deck = usePlayback((s) => s.deck);
  const isPlaying = usePlayback((s) => s.playback.isPlaying);
  const active = deck.track?.id === track.id && deck.release?.id === release.id;
  const onPlay = () => {
    if (active) return togglePlay();
    loadTrack(release, track);
    if (track.playable) void play();
  };
  return (
    <li className={`group flex items-center gap-2 rounded-md px-2 py-1 ${active ? "bg-[#2a2622]" : "hover:bg-[#1f2122]"}`} data-testid={`track-${track.position}`}>
      <span className="w-8 font-mono text-xs text-alloy">{track.position}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm text-sleeve">
          {track.title}
          {track.version ? <span className="text-ink-muted"> ({track.version})</span> : null}
        </div>
        <div className="truncate text-xs text-ink-muted">
          {track.artists.join(" & ")}
          {track.bpm ? ` · ${track.bpm} BPM` : ""}
        </div>
      </div>
      <span className="font-mono text-xs text-alloy">{formatDuration(track.durationMs)}</span>
      {track.playable ? (
        <button type="button" className={`btn btn-sm w-11 px-0 ${active ? "btn-amber" : ""}`} onClick={onPlay} aria-label={active && isPlaying ? `Pause ${track.title}` : `Play ${track.title} on the deck`} data-testid={`play-${track.position}`}>
          <Icon name={active && isPlaying ? "pause" : "play"} filled className="h-4 w-4" />
        </button>
      ) : (
        <button type="button" className="btn btn-sm px-2 text-xs" onClick={() => loadTrack(release, track)} aria-label={`Load ${track.title} (no audio available)`} title="No demonstration audio for this track" data-testid={`load-${track.position}`}>
          Cue
        </button>
      )}
      <SaveTrackButton release={release} track={track} size="xs" />
    </li>
  );
}

export function ReleaseDetails({ release, headingLevel = 2, showPageLink = true }: { release: ReleaseView; headingLevel?: 1 | 2; showPageLink?: boolean }) {
  const H = headingLevel === 1 ? "h1" : "h2";
  const playable = release.tracks.filter((t) => t.playable).length;
  const shops = [...new Map(release.recommendations.map((r) => [r.shop.id, r.shop])).values()];
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
      <SleeveFlip release={release} />
      <div className="min-w-0">
        <div className="tag text-alloy">
          {release.label?.name ?? "Unknown label"}
          {release.catalogueNumber ? ` · ${release.catalogueNumber}` : ""} · {release.format.replace(/_/g, " ")}
        </div>
        <H className="mt-1 text-2xl font-semibold leading-tight text-sleeve md:text-3xl" data-testid="release-title">
          {release.title}
        </H>
        <p className="text-lg text-ink-muted">{artistLine(release.artists)}</p>
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-muted">
          <div>
            <dt className="sr-only">Release date</dt>
            <dd>{formatDate(release.releaseDate, release.releaseDatePrecision)}</dd>
          </div>
          {release.genres.length > 0 && (
            <div>
              <dt className="sr-only">Genres</dt>
              <dd>{release.genres.map((g) => g.name).join(", ")}</dd>
            </div>
          )}
          {release.crate && (
            <div>
              <dt className="sr-only">Crate position</dt>
              <dd>
                #{release.crate.rank} in crate · score {release.crate.score}
              </dd>
            </div>
          )}
        </dl>
        <div className="mt-4">
          <SaveReleaseButton release={release} />
        </div>

        <h3 className="tag mt-6 text-alloy">
          Tracklist · {release.tracks.length} tracks{playable ? ` · ${playable} with demo audio` : " · no demo audio"}
        </h3>
        <ol className="mt-2 space-y-0.5" aria-label="Tracklist">
          {release.tracks.map((t) => (
            <TrackRow key={t.id} release={release} track={t} />
          ))}
        </ol>

        <h3 className="tag mt-6 text-alloy">Recommended by {shops.length === 1 ? "1 shop" : `${shops.length} shops`}</h3>
        <ul className="mt-2 space-y-2" data-testid="recommendations">
          {release.recommendations.map((r, i) => (
            <li key={i} className="rounded-md border border-[#2c2f32] bg-[#18191a] p-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium text-sleeve">
                  {r.shop.name} <span className="font-normal text-ink-muted">· {r.shop.town}</span>
                </span>
                <span className="tag text-amber">{RECOMMENDATION_LABEL[r.type] ?? r.type}</span>
              </div>
              {r.excerpt && <p className="mt-1 line-clamp-2 text-ink-muted">&ldquo;{r.excerpt}&rdquo;</p>}
              <div className="mt-1 text-xs text-alloy">
                {SOURCE_LABEL[r.sourceKind] ?? r.sourceKind} · seen {formatDate(r.observedAt)}
                {r.fictional ? " · fictional demo shop" : r.url ? (
                  <>
                    {" · "}
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="underline">
                      view at shop
                    </a>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {showPageLink && (
          <p className="mt-4 text-sm">
            <Link href={`/release/${release.id}`} className="text-ink-muted underline underline-offset-2 hover:text-sleeve">
              Open release page
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}

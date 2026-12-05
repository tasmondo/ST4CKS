"use client";
/** Now-playing panel beside the deck: track info, seek, volume, prev/next, remove record. */
import Link from "next/link";
import { usePlayback } from "@/stores/playback";
import { useSettings } from "@/stores/settings";
import { removeRecord, seekTo, setVolume, stepTrack } from "@/lib/playback/engine";
import { formatDuration } from "@/lib/format";
import { Icon } from "@/components/shell/Icon";
import { SaveTrackButton } from "@/components/release/SaveButtons";

export function DeckPanel({ compact = false }: { compact?: boolean }) {
  const deck = usePlayback((s) => s.deck);
  const pb = usePlayback((s) => s.playback);
  const vari = useSettings((s) => s.varispeedDemoAudio);
  const setSettings = useSettings((s) => s.set);

  if (!deck.release || !deck.track) {
    return (
      <div className="bench rounded-xl p-4 text-sm text-ink-muted" data-testid="deck-panel">
        <p className="text-sleeve">No record on the deck.</p>
        <p className="mt-1">Inspect a record in the crate and choose a track to load it onto the platter.</p>
      </div>
    );
  }
  const { release, track } = deck;
  const i = release.tracks.findIndex((t) => t.id === track.id);
  const dur = pb.durationMs ?? track.durationMs ?? 0;
  return (
    <div className="bench rounded-xl p-4" data-testid="deck-panel">
      <div className="flex items-start gap-3">
        {release.artwork.front ? <img src={release.artwork.front} alt="" className="h-14 w-14 rounded-sm object-cover shadow-md" /> : <div className="generic-sleeve h-14 w-14 rounded-sm" />}
        <div className="min-w-0 flex-1">
          <div className="tag text-alloy">
            {track.position} · {track.playable ? <span className="text-status">Demo audio</span> : <span>No audio available</span>}
          </div>
          <div className="truncate font-medium text-sleeve" data-testid="deck-track-title">
            {track.title}
            {track.version ? <span className="text-ink-muted"> ({track.version})</span> : null}
          </div>
          <div className="truncate text-sm text-ink-muted">
            {track.artists.join(" & ")} · <Link className="underline decoration-[#555] underline-offset-2 hover:text-sleeve" href={`/release/${release.id}`}>{release.title}</Link>
          </div>
        </div>
        <SaveTrackButton release={release} track={track} />
      </div>

      {track.playable ? (
        <div className="mt-4">
          <label className="sr-only" htmlFor="deck-seek">Seek</label>
          <input
            id="deck-seek"
            type="range"
            min={0}
            max={Math.max(1, Math.round(dur / 1000))}
            step={1}
            value={Math.round(pb.positionMs / 1000)}
            onChange={(e) => seekTo(Number(e.target.value) * 1000)}
            disabled={!pb.playbackCapabilities.seek}
            className="w-full accent-[#cd764b]"
            aria-valuetext={`${formatDuration(pb.positionMs)} of ${formatDuration(dur)}`}
            data-testid="deck-seek"
          />
          <div className="flex justify-between font-mono text-xs text-alloy">
            <span data-testid="deck-position">{formatDuration(pb.positionMs)}</span>
            <span>{pb.isBuffering ? "Buffering…" : formatDuration(dur)}</span>
          </div>
        </div>
      ) : (
        <p className="mt-3 rounded-md border border-[#3a3e41] bg-[#1a1b1c] p-2 text-sm text-ink-muted" role="note">
          No demonstration audio exists for this track. The platter will not start without genuine audio — CR4TES never simulates playback.
        </p>
      )}

      {pb.error && (
        <p role="alert" className="mt-3 rounded-md border border-[#7a3b2a] bg-[#2a1712] p-2 text-sm text-[#f3c3ae]">
          {pb.error}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-sm" onClick={() => stepTrack(-1)} disabled={i <= 0} aria-label="Previous track">
          <Icon name="prev" className="h-4 w-4" />
        </button>
        <button type="button" className="btn btn-sm" onClick={() => stepTrack(1)} disabled={i >= release.tracks.length - 1} aria-label="Next track">
          <Icon name="next" className="h-4 w-4" />
        </button>
        <button type="button" className="btn btn-sm" onClick={removeRecord} data-testid="remove-record">
          <Icon name="eject" className="h-4 w-4" /> Remove record
        </button>
        {!compact && (
          <label className="ml-auto flex items-center gap-2 text-sm text-ink-muted">
            <Icon name="volume" className="h-4 w-4" />
            <span className="sr-only">Volume</span>
            <input type="range" min={0} max={1} step={0.01} value={deck.volume} onChange={(e) => setVolume(Number(e.target.value))} className="w-24 accent-[#cd764b]" data-testid="deck-volume" />
          </label>
        )}
      </div>
      {!compact && (
        <label className="mt-3 flex items-start gap-2 text-xs text-ink-muted">
          <input type="checkbox" checked={vari} onChange={(e) => setSettings({ varispeedDemoAudio: e.target.checked })} className="mt-0.5 accent-[#cd764b]" data-testid="varispeed-toggle" />
          <span>Varispeed demo audio — apply the pitch fader to playback speed and pitch (demonstration audio only). Off: pitch affects the platter&rsquo;s visual speed only.</span>
        </label>
      )}
    </div>
  );
}

"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePlayback } from "@/stores/playback";
import { togglePlay } from "@/lib/playback/engine";
import { Icon } from "./Icon";

/** Persistent compact player shown on pages without the full deck. */
export function MiniPlayer() {
  const path = usePathname() ?? "/";
  const deck = usePlayback((s) => s.deck);
  const pb = usePlayback((s) => s.playback);
  if (!deck.release || !deck.track || path === "/turntable" || path === "/" || path.startsWith("/crates")) return null;
  const progress = pb.durationMs ? Math.min(1, pb.positionMs / pb.durationMs) : 0;
  return (
    <div className="fixed inset-x-2 bottom-[64px] z-30 md:bottom-4 md:left-auto md:right-4 md:w-[380px]" data-testid="mini-player">
      <div className="bench relative flex items-center gap-3 overflow-hidden rounded-xl p-2 pr-3">
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-[#2a2d30]">
          <div className="h-full bg-amber" style={{ width: `${progress * 100}%` }} />
        </div>
        {deck.release.artwork.front ? <img src={deck.release.artwork.front} alt="" className="h-11 w-11 rounded-sm object-cover" /> : <div className="generic-sleeve h-11 w-11 rounded-sm" />}
        <Link href="/turntable" className="min-w-0 flex-1">
          <div className="truncate text-sm text-sleeve">{deck.track.title}</div>
          <div className="truncate text-xs text-ink-muted">{deck.release.artists.join(" & ")} · {deck.release.title}</div>
        </Link>
        <button type="button" className="btn btn-sm w-11 px-0" onClick={togglePlay} disabled={!deck.track.playable} aria-label={pb.isPlaying ? "Pause" : "Play"}>
          <Icon name={pb.isPlaying ? "pause" : "play"} filled />
        </button>
      </div>
    </div>
  );
}

"use client";
/**
 * Interactive record crate: renderer selection (WebGL ↔ CSS fallback),
 * sideways swipe/wheel and keyboard browsing (vertical swipes scroll the page), explicit controls and a semantic
 * HTML alternative for assistive technology. Browsing state lives in the
 * crate store, so it survives inspection, navigation and renderer changes.
 * The crate is cyclic: a swiped record goes to the back of the stack.
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ReleaseView } from "@/types/view";
import { useCrateRenderer, useMotionPreference } from "@/lib/hooks/preferences";
import { useCrateStore } from "@/stores/crate";
import { usePlayback } from "@/stores/playback";
import { loadTrack, play, togglePlay } from "@/lib/playback/engine";
import { useCrateMotion } from "./useCrateMotion";
import { SWIPE_SCREEN_FRACTION, wrapIndex } from "./physics";
import { CrateCss } from "./CrateCss";

const Crate3D = dynamic(() => import("./Crate3D").then((m) => m.Crate3D), {
  ssr: false,
  loading: () => <div className="absolute inset-0 grid place-items-center text-sm text-alloy">Loading crate…</div>,
});

/** Travel (px) a swipe needs to move one record: 60% of the screen's width, but never more than the crate's width. */
const swipeDistance = (crate: HTMLElement | null) => Math.min(window.innerWidth * SWIPE_SCREEN_FRACTION, crate?.clientWidth || Infinity);

interface Props {
  crateKey: string;
  releases: ReleaseView[];
  onInspect: (release: ReleaseView, index: number) => void;
  label: string;
  emptyMessage?: React.ReactNode;
}

export function Crate({ crateKey, releases, onInspect, label, emptyMessage }: Props) {
  const stored = useCrateStore((s) => s.positions[crateKey] ?? 0);
  const setPosition = useCrateStore((s) => s.setPosition);
  const activeIndex = Math.min(stored, Math.max(0, releases.length - 1));
  const reducedMotion = useMotionPreference();
  const preferred = useCrateRenderer();
  const [webglFailed, setWebglFailed] = useState(false);
  const renderer = preferred === "webgl" && !webglFailed ? "webgl" : preferred === null ? null : "css";
  const regionRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const setIndex = useCallback((i: number) => setPosition(crateKey, wrapIndex(i, releases.length)), [crateKey, releases.length, setPosition]);
  const motion = useCrateMotion(releases.length, activeIndex, setIndex, reducedMotion);
  const { step, goTo, flush, isLocked } = motion;

  const active = releases[activeIndex];
  // Queued swipes are taken first, so INFO and PLAY always act on the record shown at the front.
  const frontIndex = useCallback(() => {
    flush();
    return Math.min(useCrateStore.getState().positions[crateKey] ?? 0, Math.max(0, releases.length - 1));
  }, [flush, crateKey, releases.length]);
  const inspect = useCallback((i: number) => {
    const r = releases[i];
    if (r) onInspect(r, i);
  }, [releases, onInspect]);
  const inspectFront = useCallback(() => inspect(frontIndex()), [inspect, frontIndex]);

  const deckReleaseId = usePlayback((s) => s.deck.release?.id ?? null);
  const deckTrackId = usePlayback((s) => s.deck.track?.id ?? null);
  const isPlaying = usePlayback((s) => s.playback.isPlaying);
  const firstPlayable = active?.tracks.find((t) => t.playable && t.audioUrl) ?? null;
  const activePlaying = !!active && !!firstPlayable && deckReleaseId === active.id && deckTrackId === firstPlayable.id && isPlaying;
  const playFront = () => {
    const r = releases[frontIndex()];
    const t = r?.tracks.find((x) => x.playable && x.audioUrl);
    if (!r || !t) return;
    const s = usePlayback.getState();
    if (s.deck.release?.id === r.id && s.deck.track?.id === t.id) return void togglePlay();
    loadTrack(r, t);
    void play();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    let handled = true;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowRight":
        step(1);
        break;
      case "ArrowUp":
      case "ArrowLeft":
        step(-1);
        break;
      case "PageDown":
        goTo(activeIndex + 5);
        break;
      case "PageUp":
        goTo(activeIndex - 5);
        break;
      case "Home":
        goTo(0);
        break;
      case "End":
        goTo(releases.length - 1);
        break;
      case "Enter":
      case " ":
        inspectFront();
        break;
      default:
        handled = false;
    }
    if (handled) e.preventDefault();
  };

  // A swipe must travel 60% of the screen's width, capped at the crate's width, to move a record.
  const { setStepPx } = motion;
  useEffect(() => {
    const el = regionRef.current;
    if (!el) return;
    const update = () => setStepPx(swipeDistance(el));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [setStepPx, releases.length]);

  // Only sideways wheel/trackpad movement browses (while the crate has focus), the same distance per record as a swipe; vertical scrolling always moves the page.
  useEffect(() => {
    const el = regionRef.current;
    if (!el) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      if (!el.contains(document.activeElement) || releases.length < 2) return;
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      const delta = e.deltaX;
      e.preventDefault();
      // Turns during the pause after a swipe are ignored.
      if (isLocked()) {
        acc = 0;
        return;
      }
      acc += delta;
      if (Math.abs(acc) >= swipeDistance(el)) {
        step(acc > 0 ? 1 : -1);
        acc = 0;
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [releases.length, step, isLocked]);

  if (!releases.length) {
    return <div className="bench grid min-h-[320px] place-items-center rounded-xl p-8 text-center text-ink-muted">{emptyMessage ?? "This crate is empty."}</div>;
  }

  const rendererProps = { releases, activeIndex, motion, onSelect: goTo, onActivate: inspect, reducedMotion };

  return (
    <section aria-label={label} className="flex flex-col gap-3">
      <div
        ref={regionRef}
        tabIndex={0}
        role="listbox"
        aria-label={`${label}. Use arrow keys to flip through records, Enter for record info.`}
        aria-activedescendant={active ? `${listId}-${activeIndex}` : undefined}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          regionRef.current?.focus({ preventScroll: true });
          motion.onPointerDown(e);
        }}
        onPointerMove={motion.onPointerMove}
        onPointerUp={() => motion.endDrag()}
        onPointerCancel={() => motion.endDrag()}
        className="crate-region relative aspect-[4/3] w-full cursor-grab touch-pan-y overflow-hidden rounded-xl bg-[radial-gradient(120%_90%_at_50%_0%,#2b2724_0%,#141312_70%)] active:cursor-grabbing sm:aspect-[16/11]"
        data-testid="crate"
        data-active-index={activeIndex}
        data-renderer={renderer ?? "pending"}
      >
        {renderer === "webgl" && <Crate3D {...rendererProps} onFailure={() => setWebglFailed(true)} />}
        {renderer === "css" && <CrateCss {...rendererProps} />}
        {/* Semantic alternative: every release is reachable without the canvas */}
        <ul className="sr-only" role="presentation">
          {releases.map((r, i) => (
            <li key={r.id} id={`${listId}-${i}`} role="option" aria-selected={i === activeIndex} aria-posinset={i + 1} aria-setsize={releases.length}>
              {r.artists.join(" & ")} – {r.title}
              {r.label ? `, ${r.label.name}` : ""}
            </li>
          ))}
        </ul>
        <div className="pointer-events-none absolute left-3 top-3 rounded bg-black/55 px-2 py-1 font-mono text-[11px] text-alloy" aria-hidden="true">
          {String(activeIndex + 1).padStart(2, "0")} / {String(releases.length).padStart(2, "0")}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-sm font-mono tracking-wider" onClick={() => step(-1)} disabled={releases.length < 2} aria-label="Prev record" data-testid="crate-prev">
          <span aria-hidden="true">↑</span> PREV
        </button>
        <button type="button" className="btn btn-sm font-mono tracking-wider" onClick={() => step(1)} disabled={releases.length < 2} aria-label="Next record" data-testid="crate-next">
          <span aria-hidden="true">↓</span> NEXT
        </button>
        <button type="button" className="btn btn-sm btn-amber font-mono tracking-wider" onClick={inspectFront} aria-label="Record info" data-testid="crate-inspect">
          <span aria-hidden="true">⊕</span> INFO
        </button>
        <button
          type="button"
          className={`btn btn-sm font-mono tracking-wider ${activePlaying ? "btn-amber" : ""}`}
          onClick={playFront}
          disabled={!firstPlayable}
          aria-label={activePlaying ? "Pause record" : "Play record"}
          title={firstPlayable ? undefined : "No audio for this record"}
          data-testid="crate-play"
        >
          {activePlaying ? (
            <>
              <span aria-hidden="true">❚❚</span> PAUSE
            </>
          ) : (
            <>
              <span aria-hidden="true">▷</span> PLAY
            </>
          )}
        </button>
        <div className="min-w-0 flex-1 truncate text-right text-sm text-ink-muted" aria-live="polite" data-testid="crate-current">
          {active ? (
            <>
              <span className="text-sleeve">{active.artists.join(" & ")}</span> — {active.title}
              {active.label ? <span className="hidden md:inline"> · {active.label.name}</span> : null}
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}

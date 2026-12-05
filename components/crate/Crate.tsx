"use client";
/**
 * Interactive record crate: renderer selection (WebGL ↔ CSS fallback),
 * pointer/touch/wheel/keyboard browsing, explicit controls and a semantic
 * HTML alternative for assistive technology. Browsing state lives in the
 * crate store, so it survives inspection, navigation and renderer changes.
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ReleaseView } from "@/types/view";
import { useCrateRenderer, useMotionPreference } from "@/lib/hooks/preferences";
import { useCrateStore } from "@/stores/crate";
import { useCrateMotion } from "./useCrateMotion";
import { CrateCss } from "./CrateCss";

const Crate3D = dynamic(() => import("./Crate3D").then((m) => m.Crate3D), {
  ssr: false,
  loading: () => <div className="absolute inset-0 grid place-items-center text-sm text-alloy">Loading crate…</div>,
});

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

  const setIndex = useCallback((i: number) => setPosition(crateKey, Math.max(0, Math.min(releases.length - 1, i))), [crateKey, releases.length, setPosition]);
  const motion = useCrateMotion(releases.length, activeIndex, setIndex, reducedMotion);

  const active = releases[activeIndex];
  const inspect = useCallback((i: number) => {
    const r = releases[i];
    if (r) onInspect(r, i);
  }, [releases, onInspect]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    let handled = true;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowRight":
        setIndex(activeIndex + 1);
        break;
      case "ArrowUp":
      case "ArrowLeft":
        setIndex(activeIndex - 1);
        break;
      case "PageDown":
        setIndex(activeIndex + 5);
        break;
      case "PageUp":
        setIndex(activeIndex - 5);
        break;
      case "Home":
        setIndex(0);
        break;
      case "End":
        setIndex(releases.length - 1);
        break;
      case "Enter":
      case " ":
        inspect(activeIndex);
        break;
      default:
        handled = false;
    }
    if (handled) e.preventDefault();
  };

  // Wheel browses only while the crate has interaction focus (never traps page scroll otherwise).
  useEffect(() => {
    const el = regionRef.current;
    if (!el) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      if (!el.contains(document.activeElement)) return;
      const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      const idx = useCrateStore.getState().positions[crateKey] ?? 0;
      const atEdge = (delta < 0 && idx <= 0) || (delta > 0 && idx >= releases.length - 1);
      if (atEdge) return; // let the page scroll at the boundaries
      e.preventDefault();
      acc += delta;
      if (Math.abs(acc) > 60) {
        setIndex(idx + Math.sign(acc));
        acc = 0;
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [crateKey, releases.length, setIndex]);

  if (!releases.length) {
    return <div className="bench grid min-h-[320px] place-items-center rounded-xl p-8 text-center text-ink-muted">{emptyMessage ?? "This crate is empty."}</div>;
  }

  const rendererProps = { releases, activeIndex, motion, onSelect: setIndex, onActivate: inspect, reducedMotion };

  return (
    <section aria-label={label} className="flex flex-col gap-3">
      <div
        ref={regionRef}
        tabIndex={0}
        role="listbox"
        aria-label={`${label}. Use arrow keys to flip through records, Enter to inspect.`}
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
        <ul className="sr-only">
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
        <button type="button" className="btn btn-sm" onClick={() => setIndex(activeIndex - 1)} disabled={activeIndex <= 0} aria-label="Previous record" data-testid="crate-prev">
          <span aria-hidden="true">↑</span> Prev
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setIndex(activeIndex + 1)} disabled={activeIndex >= releases.length - 1} aria-label="Next record" data-testid="crate-next">
          Next <span aria-hidden="true">↓</span>
        </button>
        <button type="button" className="btn btn-sm btn-amber" onClick={() => inspect(activeIndex)} data-testid="crate-inspect">
          Inspect record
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

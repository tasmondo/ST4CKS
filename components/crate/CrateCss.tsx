"use client";
/**
 * High-fidelity 2.5D crate renderer (CSS 3D transforms). Used when WebGL is
 * unavailable/unreliable or the user picks low visual quality. Shares the
 * pose model and motion controller with the WebGL renderer.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReleaseView } from "@/types/view";
import { cyclicOffset, sleevePose } from "./physics";
import type { CrateRendererProps } from "./types";
import { GenericSleeve } from "./GenericSleeve";

/** Records drawn: the front one, the one in transit or last sent to the back, and this many behind. */
const WINDOW_BEHIND = 14;

/** Indices within the drawn window at browse position pos (the crate is cyclic). */
function windowAt(pos: number, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const d = cyclicOffset(i, pos, n);
    if (d <= WINDOW_BEHIND) out.push(i); // includes the record in transit or just sent to the back (d < 0)
  }
  return out;
}

export function CrateCss({ releases, activeIndex, motion, onSelect, onActivate }: CrateRendererProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const sleeveRefs = useRef(new Map<number, HTMLDivElement>());
  const shadeRefs = useRef(new Map<number, HTMLDivElement>());
  const [size, setSize] = useState({ w: 600, h: 420 });
  const [win, setWin] = useState<string>(() => windowAt(activeIndex, releases.length).join(","));

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setSize({ w: e.contentRect.width, h: e.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const S = Math.max(140, Math.min(size.w * 0.56, size.h * 0.66));
  const dz = S * 0.024;
  const baseY = size.h * 0.9;

  useEffect(() => {
    motion.setStepPx(S * 0.22);
  }, [S, motion]);

  // Per-frame transform updates (no React re-render).
  const applyRef = useRef<(pos: number) => void>(() => {});
  useLayoutEffect(() => {
    applyRef.current(motion.pos.current);
  });
  useEffect(() => {
    const apply = (pos: number) => {
      const next = windowAt(pos, releases.length).join(",");
      setWin((w) => (w === next ? w : next));
      for (const [i, el] of sleeveRefs.current) {
        const p = sleevePose(i, pos, releases.length);
        el.style.transform = `translate3d(${(p.x * S).toFixed(2)}px, ${(-p.lift * S).toFixed(2)}px, ${(-p.depth * dz).toFixed(2)}px) rotateX(${p.tilt.toFixed(2)}deg) rotateZ(${p.roll.toFixed(2)}deg)`;
        const shade = shadeRefs.current.get(i);
        if (shade) {
          const d = cyclicOffset(i, pos, releases.length);
          const behind = d >= 0 ? d : -d * (releases.length - 1); // in transit: shade as it travels back
          // Occlusion: records behind the active one sit in the shadow of the stack.
          const o = behind > 0.5 ? Math.min(0.62, 0.25 + behind * 0.05) : behind < -0.5 ? 0.35 : 0.04 + Math.abs(behind) * 0.2;
          shade.style.opacity = o.toFixed(3);
        }
      }
    };
    applyRef.current = apply;
    return motion.subscribe(apply);
  }, [motion, releases.length, S, dz]);

  const visible = win ? win.split(",").map(Number) : [];

  return (
    <div ref={stageRef} className="crate-stage absolute inset-0 overflow-hidden" data-renderer="css">
      <div
        className="crate-box absolute"
        style={{ left: "50%", top: 0, width: 0, height: 0, transform: `translate3d(0, ${baseY}px, ${-S * 0.2}px) rotateX(-24deg)` }}
      >
        {/* Back panel */}
        <div className="wood absolute rounded-sm" style={{ width: S * 1.14, height: S * 0.52, left: -S * 0.57, top: -S * 0.52, transform: `translateZ(${-(releases.length + 4) * dz}px)`, filter: "brightness(0.55)" }} aria-hidden="true" />
        {/* Side panels */}
        {[-1, 1].map((sgn) => (
          <div
            key={sgn}
            className="wood absolute"
            aria-hidden="true"
            style={{
              width: (releases.length + 6) * dz,
              height: S * 0.5,
              left: sgn * S * 0.57 - ((releases.length + 6) * dz) / 2,
              top: -S * 0.5,
              transform: `translateZ(${(-(releases.length + 6) * dz) / 2 + dz * 2}px) rotateY(${sgn * 90}deg)`,
              filter: `brightness(${sgn > 0 ? 0.5 : 0.7})`,
            }}
          />
        ))}
        {/* Floor shadow */}
        <div aria-hidden="true" className="absolute" style={{ width: S * 1.14, height: (releases.length + 6) * dz, left: -S * 0.57, top: -((releases.length + 6) * dz) / 2, transform: `translateZ(${(-(releases.length + 6) * dz) / 2 + dz * 2}px) rotateX(90deg)`, background: "#0b0908" }} />

        {visible.map((i) => {
          const r = releases[i]!;
          const lod = cyclicOffset(i, activeIndex, releases.length) <= 9;
          return (
            <div
              key={r.id}
              ref={(el) => {
                if (el) sleeveRefs.current.set(i, el);
                else sleeveRefs.current.delete(i);
              }}
              className="sleeve"
              style={{ width: S, height: S, left: -S / 2, top: -S, transformStyle: "preserve-3d", pointerEvents: i === activeIndex ? "auto" : "none" }}
              onClick={(e) => {
                e.stopPropagation();
                if (motion.isDragging()) return;
                if (i === activeIndex) onActivate(i);
                else onSelect(i);
              }}
              data-index={i}
              data-testid={i === activeIndex ? "active-sleeve" : undefined}
              aria-hidden="true"
            >
              <SleeveFace release={r} lod={lod} />
              <div className="sleeve-face pointer-events-none" style={{ transform: "rotateY(180deg)", backfaceVisibility: "hidden", background: r.artwork.back && lod ? `center/cover url(${r.artwork.back})` : "linear-gradient(180deg,#e9e5da,#d4cfc2)" }}>
                {!r.artwork.back && <SleeveBackPrint release={r} />}
              </div>
              <div className="sleeve-edge pointer-events-none" style={{ background: r.artwork.dominant ? `linear-gradient(90deg, ${r.artwork.dominant}, #ece8de 50%, ${r.artwork.dominant})` : undefined }} />
              <div
                ref={(el) => {
                  if (el) shadeRefs.current.set(i, el);
                  else shadeRefs.current.delete(i);
                }}
                className="pointer-events-none absolute inset-0"
                style={{ background: "linear-gradient(180deg, #000000 0%, #000000aa 60%, #000000ee 100%)", opacity: 0.3, backfaceVisibility: "hidden" }}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/4" style={{ background: "linear-gradient(180deg, transparent, #0008)", backfaceVisibility: "hidden" }} />
            </div>
          );
        })}

        {/* Front panel (records sit inside the crate) */}
        <div
          aria-hidden="true"
          className="wood absolute rounded-sm"
          style={{ width: S * 1.18, height: S * 0.34, left: -S * 0.59, top: -S * 0.34, transform: `translateZ(${dz * 3}px)`, boxShadow: "inset 0 2px 0 #ffffff22, inset 0 -6px 12px #0006, 0 18px 30px -10px #000" }}
        >
          <div className="absolute left-1/2 top-[22%] h-[18%] w-[22%] -translate-x-1/2 rounded-full bg-black/70 shadow-[inset_0_2px_4px_#000]" />
          <span className="absolute bottom-[14%] left-[5%] font-mono text-[10px] tracking-[0.3em] text-black/40">CR4TES · CRATE</span>
        </div>
      </div>
    </div>
  );
}

function SleeveFace({ release, lod }: { release: ReleaseView; lod: boolean }) {
  if (!release.artwork.front) {
    return (
      <div className="sleeve-face" style={{ backfaceVisibility: "hidden" }}>
        <GenericSleeve release={release} />
      </div>
    );
  }
  return (
    <div
      className="sleeve-face"
      style={{
        backfaceVisibility: "hidden",
        backgroundImage: lod ? `url(${release.artwork.front})` : undefined,
        backgroundColor: release.artwork.dominant ?? "#333",
      }}
    />
  );
}

function SleeveBackPrint({ release }: { release: ReleaseView }) {
  return (
    <div className="absolute inset-0 p-[8%] font-mono text-[9px] leading-tight text-black/60">
      <div className="font-sans text-[11px] font-semibold text-black/75">{release.label?.name ?? ""}</div>
      <div>{release.catalogueNumber}</div>
    </div>
  );
}

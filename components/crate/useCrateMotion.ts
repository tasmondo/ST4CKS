"use client";
/**
 * Browse-position motion controller shared by both crate renderers.
 * Keeps a continuous position in a ref and notifies subscribers each frame
 * while moving; the loop sleeps when settled (no idle GPU/CPU use).
 */
import { useCallback, useEffect, useRef } from "react";
import { clampIndex, rubberBand, springStep } from "./physics";

type Listener = (pos: number) => void;

export function useCrateMotion(count: number, index: number, onIndex: (i: number) => void, reducedMotion: boolean) {
  const pos = useRef(index);
  const vel = useRef(0);
  const target = useRef(index);
  const dragging = useRef<null | { start: number; startPos: number; last: number; lastT: number; v: number; axis: "x" | "y" | null; sx: number; sy: number; moved: boolean }>(null);
  const listeners = useRef(new Set<Listener>());
  const raf = useRef(0);
  const stepPx = useRef(70);

  const emit = useCallback(() => {
    for (const l of listeners.current) l(pos.current);
  }, []);

  const loop = useCallback(() => {
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!dragging.current) {
        if (reducedMotion) {
          pos.current = target.current;
          vel.current = 0;
        } else {
          const s = springStep(pos.current, vel.current, target.current, dt);
          pos.current = s.pos;
          vel.current = s.vel;
        }
      }
      emit();
      const settled = !dragging.current && Math.abs(pos.current - target.current) < 0.0005 && Math.abs(vel.current) < 0.001;
      if (settled) {
        pos.current = target.current;
        vel.current = 0;
        emit();
        raf.current = 0;
        return;
      }
      raf.current = requestAnimationFrame(tick);
    };
    if (!raf.current) raf.current = requestAnimationFrame(tick);
  }, [emit, reducedMotion]);

  // External index changes (buttons, keyboard, list selection).
  useEffect(() => {
    target.current = clampIndex(index, count);
    loop();
  }, [index, count, loop]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const subscribe = useCallback((l: Listener) => {
    listeners.current.add(l);
    l(pos.current);
    return () => {
      listeners.current.delete(l);
    };
  }, []);

  const setStepPx = useCallback((px: number) => {
    stepPx.current = Math.max(30, px);
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0) return;
    dragging.current = { start: 0, startPos: pos.current, last: 0, lastT: performance.now(), v: 0, axis: null, sx: e.clientX, sy: e.clientY, moved: false };
  }, []);

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const d = dragging.current;
      if (!d) return;
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      if (!d.axis) {
        if (Math.hypot(dx, dy) < 6) return;
        d.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }
      d.moved = true;
      // Pull toward you (drag down) or swipe left to advance through the crate.
      const travel = d.axis === "y" ? dy : -dx;
      const now = performance.now();
      const raw = d.startPos + travel / stepPx.current;
      const next = rubberBand(raw, count);
      const dt = Math.max(1, now - d.lastT) / 1000;
      d.v = 0.7 * d.v + 0.3 * ((next - pos.current) / dt);
      d.lastT = now;
      pos.current = next;
      emit();
      loop();
    },
    [count, emit, loop],
  );

  const endDrag = useCallback(() => {
    const d = dragging.current;
    dragging.current = null;
    if (!d) return false;
    if (d.moved) {
      // Subtle inertia: project velocity, then settle on the nearest record.
      const projected = pos.current + Math.max(-4, Math.min(4, d.v * 0.12));
      const i = clampIndex(Math.round(projected), count);
      target.current = i;
      vel.current = d.v * 0.3;
      onIndex(i);
      loop();
    }
    return d.moved;
  }, [count, onIndex, loop]);

  return { pos, subscribe, setStepPx, onPointerDown, onPointerMove, endDrag, isDragging: () => !!dragging.current };
}

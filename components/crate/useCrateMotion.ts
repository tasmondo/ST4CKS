"use client";
/**
 * Browse-position motion controller shared by both crate renderers.
 * Keeps a continuous, unbounded position in a ref (the crate is cyclic: a
 * swiped record goes to the back) and notifies subscribers each frame while
 * moving; the loop sleeps when settled (no idle GPU/CPU use).
 *
 * Only horizontal swipes browse: a swipe left sends the front record to the
 * back, a swipe right brings the last one forward. A swipe has to travel the
 * step distance (60% of the screen's width, capped at the crate's width; set by the crate) to move a
 * record; anything shorter settles back. Vertical swipes are left to the page, so they scroll it.
 *
 * Swipes go one record at a time with a brief pause after each
 * (SWIPE_PAUSE_MS). Steps asked for during the pause (buttons, keys) are
 * queued and taken one by one; drags and wheel turns during it are ignored.
 */
import { useCallback, useEffect, useRef } from "react";
import { shortestDelta, springStep, swipeBand, SWIPE_PAUSE_MS, SWIPE_PAUSE_REDUCED_MS, wrapIndex } from "./physics";

type Listener = (pos: number) => void;

const MAX_QUEUE = 5;

export function useCrateMotion(count: number, index: number, onIndex: (i: number) => void, reducedMotion: boolean) {
  const pos = useRef(index);
  const vel = useRef(0);
  const target = useRef(index);
  const dragging = useRef<null | { base: number; sx: number; sy: number; travel: number; moved: boolean }>(null);
  const listeners = useRef(new Set<Listener>());
  const raf = useRef(0);
  const stepPx = useRef(600); // the travel needed to move one record (see Crate's swipeDistance)
  const lockedUntil = useRef(0);
  const queued = useRef(0);
  const drainTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pauseMs = reducedMotion ? SWIPE_PAUSE_REDUCED_MS : SWIPE_PAUSE_MS;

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

  const isLocked = useCallback(() => performance.now() < lockedUntil.current, []);

  // Move the target by `delta` records, report the new index, and start the pause.
  const commit = useCallback(
    (delta: number) => {
      if (!delta || count < 2) return;
      target.current = Math.round(target.current) + delta;
      onIndex(wrapIndex(target.current, count));
      loop();
      lockedUntil.current = performance.now() + pauseMs;
      if (drainTimer.current) clearTimeout(drainTimer.current);
      drainTimer.current = setTimeout(() => {
        drainTimer.current = null;
        const q = queued.current;
        if (q) {
          const s = Math.sign(q);
          queued.current = q - s;
          commit(s);
        }
      }, pauseMs);
    },
    [count, onIndex, loop, pauseMs],
  );

  /** One record forward (+1) or back (−1); queued during the pause after the previous swipe. */
  const step = useCallback(
    (dir: 1 | -1) => {
      if (count < 2) return;
      if (isLocked() || queued.current) queued.current = Math.max(-MAX_QUEUE, Math.min(MAX_QUEUE, queued.current + dir));
      else commit(dir);
    },
    [count, commit, isLocked],
  );

  /** Jump straight to record i (Home/End, PageUp/Down, picking a sleeve) in one movement. */
  const goTo = useCallback(
    (i: number) => {
      queued.current = 0;
      commit(shortestDelta(wrapIndex(target.current, count), wrapIndex(i, count), count));
    },
    [count, commit],
  );

  /** Take any queued steps now, in one movement (before inspecting or playing the front record). */
  const flush = useCallback(() => {
    const q = queued.current;
    queued.current = 0;
    if (q) commit(q);
  }, [commit]);

  // External index changes (restored positions, a different crate): follow without animating a lap.
  useEffect(() => {
    if (count < 1) return;
    const d = shortestDelta(wrapIndex(target.current, count), wrapIndex(index, count), count);
    if (d) {
      target.current = Math.round(target.current) + d;
      loop();
    }
  }, [index, count, loop]);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      if (drainTimer.current) clearTimeout(drainTimer.current);
    },
    [],
  );

  const subscribe = useCallback((l: Listener) => {
    listeners.current.add(l);
    l(pos.current);
    return () => {
      listeners.current.delete(l);
    };
  }, []);

  const setStepPx = useCallback((px: number) => {
    stepPx.current = Math.max(60, px);
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0 || count < 2 || isLocked() || queued.current) return;
      dragging.current = { base: Math.round(target.current), sx: e.clientX, sy: e.clientY, travel: 0, moved: false };
    },
    [count, isLocked],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const d = dragging.current;
      if (!d) return;
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      if (!d.moved) {
        if (Math.hypot(dx, dy) < 8) return;
        // A mostly vertical movement belongs to the page (it scrolls): let go of it.
        if (Math.abs(dy) >= Math.abs(dx)) {
          dragging.current = null;
          return;
        }
        d.moved = true;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }
      // Swipe left to send the front record to the back, right to bring the last one forward.
      d.travel = -dx;
      pos.current = d.base + swipeBand(d.travel / stepPx.current);
      emit();
      loop();
    },
    [emit, loop],
  );

  const endDrag = useCallback(() => {
    const d = dragging.current;
    dragging.current = null;
    if (!d) return false;
    if (d.moved) {
      // One record per swipe, and only once the swipe has covered the step distance.
      const dir = Math.abs(d.travel) >= stepPx.current ? Math.sign(d.travel) : 0;
      target.current = d.base;
      vel.current = 0;
      if (dir) commit(dir);
      else loop();
    }
    return d.moved;
  }, [commit, loop]);

  return { pos, subscribe, setStepPx, step, goTo, flush, onPointerDown, onPointerMove, endDrag, isDragging: () => !!dragging.current, isLocked };
}

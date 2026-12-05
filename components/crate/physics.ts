/**
 * Shared crate pose model used by both the WebGL and CSS renderers, so the
 * browsing behaviour is identical whichever engine draws it.
 *
 * Records are ordered front (index 0) to back. `pos` is the continuous
 * browse position. Records in front of the browse position are flipped
 * forward against the front of the crate; the active record stands upright
 * (leaning back slightly, lifted a touch); records behind lean back and are
 * tightly packed, opening a small gap behind the active sleeve.
 */
export interface SleevePose {
  /** Lean in degrees: negative = toward the viewer (flipped), positive = leaning back. */
  tilt: number;
  /** Depth offset in sleeve-thickness units (0 = front slot, positive = further back). */
  depth: number;
  /** Vertical lift as a fraction of sleeve height. */
  lift: number;
  /** Lateral offset as fraction of sleeve width (natural misalignment). */
  x: number;
  /** In-plane rotation (deg) for natural irregularity. */
  roll: number;
  /** 1 for the active record, decreasing with distance (for LOD/emphasis). */
  focus: number;
}

/** Flipped records rest against the crate's front wall (≈ −42° from vertical), not lying flat. */
export const FLIPPED_TILT = -42;
export const ACTIVE_TILT = 9;
export const BACK_TILT = 15;

function smoothstep(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Deterministic per-sleeve irregularity in [-1, 1]. */
export function jitter(i: number, salt: number): number {
  const s = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

export function sleevePose(i: number, pos: number): SleevePose {
  const d = i - pos;
  // Tilt: flipped (d ≤ −1) → active (d = 0) → leaning back (d ≥ 1).
  let tilt: number;
  if (d <= 0) {
    const t = smoothstep(-1, 0, d);
    // Flipped records stack slightly more upright the further forward they are (resting on each other).
    const stack = Math.min(12, Math.max(0, -d - 1) * 0.9);
    tilt = FLIPPED_TILT + stack + (ACTIVE_TILT - FLIPPED_TILT - stack) * t;
  } else {
    const t = smoothstep(0, 1, d);
    const pack = Math.min(4, d) * 0.6;
    tilt = ACTIVE_TILT + (BACK_TILT + 4 - pack - ACTIVE_TILT) * t;
  }
  tilt += jitter(i, 1) * 0.9;
  // Depth: base packing plus a gap opening behind the active record.
  const gap = d > 0 ? 2.6 * smoothstep(0, 1.2, d) : 0;
  const depth = i + gap;
  const focus = Math.max(0, 1 - Math.abs(d));
  return {
    tilt,
    depth,
    lift: 0.045 * focus,
    x: jitter(i, 2) * 0.012,
    roll: jitter(i, 3) * 0.55,
    focus,
  };
}

export function clampIndex(i: number, n: number): number {
  return Math.max(0, Math.min(n - 1, i));
}

/** Rubber-band clamp for dragging beyond the first/last record. */
export function rubberBand(pos: number, n: number): number {
  const max = n - 1;
  if (pos < 0) return -Math.min(0.6, Math.sqrt(-pos) * 0.35);
  if (pos > max) return max + Math.min(0.6, Math.sqrt(pos - max) * 0.35);
  return pos;
}

/** Critically damped spring step toward `target`. */
export function springStep(pos: number, vel: number, target: number, dt: number, stiffness = 180, damping = 26) {
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let k = 0; k < steps; k++) {
    const a = -stiffness * (pos - target) - damping * vel;
    vel += a * h;
    pos += vel * h;
  }
  return { pos, vel };
}

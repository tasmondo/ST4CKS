/**
 * Shared crate pose model used by both the WebGL and CSS renderers, so the
 * browsing behaviour is identical whichever engine draws it.
 *
 * The crate is cyclic. `pos` is a continuous, unbounded browse position;
 * record i sits `cyclicOffset(i, pos, n)` places behind the front. The
 * active record (offset 0) stands at the front, upright and lifted a touch;
 * records behind lean back, tightly packed, with a small gap opening behind
 * the active sleeve. A swiped record (offset between 0 and −1) is lifted
 * out of the crate and dropped in at the back, so browsing never runs out.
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

/** A swipe must travel this fraction of the screen's width to move a record (capped at the crate's width). */
export const SWIPE_SCREEN_FRACTION = 0.6;

/** Brief pause after each swipe before the next one is taken (ms). */
export const SWIPE_PAUSE_MS = 550;
export const SWIPE_PAUSE_REDUCED_MS = 300;

/** Positive modulo: an index in [0, n). */
export function wrapIndex(i: number, n: number): number {
  return n > 0 ? ((Math.round(i) % n) + n) % n : 0;
}

/**
 * Places behind the front for record i at browse position pos, in [−1, n − 1).
 * Offsets in [−1, 0) are the transit path to the back; −1 itself is the back of the stack.
 */
export function cyclicOffset(i: number, pos: number, n: number): number {
  if (n <= 1) return i - pos;
  const d = (((i - pos + 1) % n) + n) % n - 1;
  return d;
}

/** Shortest signed step count from index `from` to index `to` in a cyclic crate of n. */
export function shortestDelta(from: number, to: number, n: number): number {
  if (n <= 1) return 0;
  let d = wrapIndex(to - from, n);
  if (d > n / 2) d -= n;
  return d;
}

/** Pose of a record standing d ≥ 0 places behind the front. */
function standingPose(i: number, d: number): SleevePose {
  const t = smoothstep(0, 1, d);
  const pack = Math.min(4, d) * 0.6;
  const tilt = ACTIVE_TILT + (BACK_TILT + 4 - pack - ACTIVE_TILT) * t + jitter(i, 1) * 0.9;
  const gap = d > 0 ? 2.6 * smoothstep(0, 1.2, d) : 0;
  const focus = Math.max(0, 1 - d);
  return { tilt, depth: d + gap, lift: 0.045 * focus, x: jitter(i, 2) * 0.012, roll: jitter(i, 3) * 0.55, focus };
}

/** Peak lift (fraction of sleeve height) of a record moving to the back: clears the stack. */
export const TRANSIT_LIFT = 1.08;

export function sleevePose(i: number, pos: number, n: number): SleevePose {
  const d = cyclicOffset(i, pos, n);
  if (d >= 0 || n <= 1) return standingPose(i, Math.max(0, d));
  // In transit (0 > d ≥ −1): lift out of the front, travel over the stack, drop in at the back.
  const u = Math.min(1, -d);
  const front = standingPose(i, 0);
  const back = standingPose(i, n - 1);
  const k = smoothstep(0.2, 0.8, u);
  return {
    tilt: front.tilt + (back.tilt - front.tilt) * smoothstep(0, 1, u),
    depth: front.depth + (back.depth - front.depth) * k,
    lift: front.lift + (back.lift - front.lift) * u + TRANSIT_LIFT * Math.sin(Math.PI * u),
    x: front.x,
    roll: front.roll,
    focus: 1 - u,
  };
}

/** Elastic overshoot when a drag goes past one record (swipes take one record at a time). */
export function swipeBand(offset: number): number {
  const a = Math.abs(offset);
  if (a <= 1) return offset;
  return Math.sign(offset) * (1 + Math.min(0.25, Math.sqrt(a - 1) * 0.25));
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

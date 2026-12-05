/**
 * Calibrated turntable geometry (spec §70, §73–74).
 *
 * Units are deck-space pixels in a 1000 × 790 view box, derived from the
 * proportions of a professional direct-drive deck (≈453 × 353 mm chassis,
 * 2.163 px/mm): 332 mm platter, 12" record, 100 mm label, 215 mm
 * pivot-to-spindle and 230 mm effective arm length.
 */
export const DECK_W = 1000;
export const DECK_H = 790;
export const PX_PER_MM = 2.163;

export const CENTER = { x: 415, y: 392 } as const;
export const PLATTER_R = 359;
export const STROBE_INNER_R = 330;
export const SLIPMAT_R = 334;
export const RECORD_R = 327;
export const LABEL_R = 108;
/** Outer edge of the lead-in groove. */
export const LEAD_IN_R = 316;
/** Innermost playable groove (end of the last track). */
export const INNER_R = 132;

export const PIVOT = { x: 815, y: 157 } as const;
/** Effective pivot-to-stylus length. */
export const ARM_LENGTH = 497;
/** Arm parked on its rest, pointing toward the front of the deck. */
export const REST_ANGLE_DEG = 90;
export const MIN_ANGLE_DEG = 86;
export const MAX_ANGLE_DEG = 140;

const DEG = 180 / Math.PI;

export const PIVOT_TO_SPINDLE = Math.hypot(CENTER.x - PIVOT.x, CENTER.y - PIVOT.y);

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Stylus tip position for a given arm angle (degrees, screen coordinates, y down). */
export function stylusPosition(angleDeg: number): { x: number; y: number } {
  const a = angleDeg / DEG;
  return { x: PIVOT.x + ARM_LENGTH * Math.cos(a), y: PIVOT.y + ARM_LENGTH * Math.sin(a) };
}

export function stylusRadius(angleDeg: number): number {
  const s = stylusPosition(angleDeg);
  return Math.hypot(s.x - CENTER.x, s.y - CENTER.y);
}

/**
 * Arm angle that places the stylus at `radius` from the spindle, using the
 * law of cosines on the pivot–spindle–stylus triangle. The solution on the
 * front side of the record (nearest the rest position) is returned.
 */
export function angleForRadius(radius: number): number {
  const d = PIVOT_TO_SPINDLE;
  const L = ARM_LENGTH;
  const r = clamp(radius, Math.abs(d - L) + 1e-6, d + L - 1e-6);
  const cosAlpha = (d * d + L * L - r * r) / (2 * d * L);
  const alpha = Math.acos(clamp(cosAlpha, -1, 1)) * DEG;
  const towardCenter = Math.atan2(CENTER.y - PIVOT.y, CENTER.x - PIVOT.x) * DEG;
  return towardCenter - alpha;
}

/** desiredRadius = outer − progress × (outer − inner); progress clamped to [0,1]. */
export function radiusForProgress(progress: number, outer = LEAD_IN_R, inner = INNER_R): number {
  const p = Number.isFinite(progress) ? clamp(progress, 0, 1) : 0;
  return outer - p * (outer - inner);
}

export function progressFrom(positionMs: number, durationMs: number | null | undefined): number {
  if (!durationMs || !Number.isFinite(durationMs) || durationMs <= 0) return 0;
  if (!Number.isFinite(positionMs)) return 0;
  return clamp(positionMs / durationMs, 0, 1);
}

export function angleForProgress(progress: number): number {
  return clamp(angleForRadius(radiusForProgress(progress)), MIN_ANGLE_DEG, MAX_ANGLE_DEG);
}

export const LEAD_IN_ANGLE = angleForRadius(LEAD_IN_R);
export const INNER_ANGLE = angleForRadius(INNER_R);

/* ------------------------------------------------------------------ */
/* Rotation                                                            */
/* ------------------------------------------------------------------ */

export type BaseRpm = 33.333 | 45;
export const RPM_33 = 100 / 3;
export const RPM_45 = 45;
export const PITCH_RANGE = 8;

/** visualRPM = baseRPM × (1 + pitch/100) */
export function visualRpm(baseRpm: number, pitchPercent: number): number {
  return baseRpm * (1 + pitchPercent / 100);
}

export function degreesPerSecond(baseRpm: number, pitchPercent: number): number {
  return (visualRpm(baseRpm, pitchPercent) * 360) / 60;
}

export function secondsPerRevolution(baseRpm: number, pitchPercent = 0): number {
  return 60 / visualRpm(baseRpm, pitchPercent);
}

/** Quantise pitch to the fader's 0.1 % steps, keeping exact zero. */
export function quantisePitch(p: number): number {
  const q = Math.round(clamp(p, -PITCH_RANGE, PITCH_RANGE) * 10) / 10;
  return Object.is(q, -0) ? 0 : q;
}

/**
 * Motor model: angular velocity approaches the target with a first-order
 * response (fast start, slightly slower electronic brake). Angle is
 * integrated continuously — never reset — so pause/resume and speed changes
 * never jump.
 */
export interface MotorState {
  angle: number; // degrees, unbounded
  velocity: number; // degrees / second
}

export function stepMotor(s: MotorState, targetVelocity: number, dt: number, opts: { spinUpTau?: number; brakeTau?: number } = {}): MotorState {
  const tau = targetVelocity >= s.velocity ? (opts.spinUpTau ?? 0.18) : (opts.brakeTau ?? 0.22);
  const k = 1 - Math.exp(-Math.max(0, dt) / tau);
  let v = s.velocity + (targetVelocity - s.velocity) * k;
  // Snap once imperceptibly close (braking to a stop: < 0.5°/s, i.e. under 0.1 RPM).
  if (Math.abs(v - targetVelocity) < (targetVelocity === 0 ? 0.5 : 0.01)) v = targetVelocity;
  // Trapezoidal integration
  const angle = s.angle + ((s.velocity + v) / 2) * dt;
  return { angle, velocity: v };
}

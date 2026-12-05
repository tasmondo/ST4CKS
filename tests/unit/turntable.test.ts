import {
  angleForProgress, angleForRadius, CENTER, degreesPerSecond, INNER_R, LEAD_IN_R, PIVOT, PLATTER_R, progressFrom, quantisePitch, RECORD_R,
  REST_ANGLE_DEG, RPM_33, RPM_45, secondsPerRevolution, stepMotor, stylusPosition, stylusRadius, visualRpm, LABEL_R, DECK_W, DECK_H,
} from "@/lib/turntable/geometry";

describe("rotation speed (UI-06, UI-12)", () => {
  it("33⅓ RPM is exactly 1.8 s per revolution", () => {
    expect(secondsPerRevolution(RPM_33)).toBeCloseTo(1.8, 10);
    expect(degreesPerSecond(RPM_33, 0)).toBeCloseTo(200, 10);
    expect(secondsPerRevolution(RPM_45)).toBeCloseTo(60 / 45, 10);
  });
  it("visualRPM = base × (1 + pitch/100)", () => {
    expect(visualRpm(RPM_33, 8)).toBeCloseTo((100 / 3) * 1.08, 10);
    expect(visualRpm(RPM_33, -8)).toBeCloseTo((100 / 3) * 0.92, 10);
    expect(visualRpm(RPM_45, 3.3)).toBeCloseTo(45 * 1.033, 10);
  });
  it("pitch quantises to 0.1 %, clamps to ±8 and resets to exact (positive) zero", () => {
    expect(quantisePitch(3.14159)).toBe(3.1);
    expect(quantisePitch(12)).toBe(8);
    expect(quantisePitch(-12)).toBe(-8);
    expect(Object.is(quantisePitch(-0.04), 0)).toBe(true);
    expect(visualRpm(RPM_33, quantisePitch(0))).toBe(RPM_33);
  });
  it("the integrated motor reaches the configured RPM within 2 % (UI-06)", () => {
    let s = { angle: 0, velocity: 0 };
    const target = degreesPerSecond(RPM_33, 0);
    for (let i = 0; i < 120; i++) s = stepMotor(s, target, 1 / 60); // 2 s spin-up
    const a0 = s.angle;
    for (let i = 0; i < 600; i++) s = stepMotor(s, target, 1 / 60); // 10 s measured
    const rpm = ((s.angle - a0) / 360 / 10) * 60;
    expect(Math.abs(rpm - RPM_33) / RPM_33).toBeLessThan(0.02);
  });
  it("spin-up and braking are gradual, and the angle never jumps", () => {
    let s = { angle: 0, velocity: 0 };
    s = stepMotor(s, 200, 1 / 60);
    expect(s.velocity).toBeGreaterThan(0);
    expect(s.velocity).toBeLessThan(200);
    const before = s.angle;
    s = stepMotor(s, 0, 1 / 60);
    expect(s.angle).toBeGreaterThan(before);
    for (let i = 0; i < 180; i++) s = stepMotor(s, 0, 1 / 60);
    expect(s.velocity).toBe(0);
  });
});

describe("tonearm geometry (UI-09, UI-10, UX-07, UX-08, UX-10)", () => {
  it("rest position keeps the stylus off the record", () => {
    expect(stylusRadius(REST_ANGLE_DEG)).toBeGreaterThan(PLATTER_R);
  });
  it("lead-in and run-out angles place the stylus on the calibrated radii", () => {
    expect(stylusRadius(angleForRadius(LEAD_IN_R))).toBeCloseTo(LEAD_IN_R, 6);
    expect(stylusRadius(angleForRadius(INNER_R))).toBeCloseTo(INNER_R, 6);
    expect(LEAD_IN_R).toBeLessThan(RECORD_R);
    expect(INNER_R).toBeGreaterThan(LABEL_R);
  });
  it("the stylus moves monotonically inward as playback progresses", () => {
    let prev = Infinity;
    for (let p = 0; p <= 1.0001; p += 0.01) {
      const r = stylusRadius(angleForProgress(p));
      expect(r).toBeLessThan(prev + 1e-9);
      prev = r;
    }
  });
  it("seeking maps directly to the corresponding arm position", () => {
    const d = 300_000;
    const mid = angleForProgress(progressFrom(150_000, d));
    expect(stylusRadius(mid)).toBeCloseTo((LEAD_IN_R + INNER_R) / 2, 4);
    expect(progressFrom(400_000, d)).toBe(1);
    expect(progressFrom(10, null)).toBe(0);
  });
  it("the pivot is fixed and arm length constant across the arc", () => {
    for (const a of [90, 100, 110, 120, 130]) {
      const s = stylusPosition(a);
      expect(Math.hypot(s.x - PIVOT.x, s.y - PIVOT.y)).toBeCloseTo(497, 6);
    }
  });
  it("the arm sweep never crosses the start/stop button region", () => {
    // Start/stop occupies x 40–168, y 690–752 in deck units.
    for (let a = 86; a <= 140; a += 0.5) {
      for (let t = 0.25; t <= 1; t += 0.05) {
        const x = PIVOT.x + 497 * t * Math.cos((a * Math.PI) / 180);
        const y = PIVOT.y + 497 * t * Math.sin((a * Math.PI) / 180);
        expect(x >= 40 && x <= 168 && y >= 690 && y <= 752).toBe(false);
      }
    }
  });
  it("the 33⅓ speed control is closer to the platter than to the start/stop button (UX-11)", () => {
    const button = { x: 243, y: 753, w: 54, h: 26 }; // 33⅓ button (centre x 270)
    const nearestOnButton = (px: number, py: number) => [Math.max(button.x, Math.min(px, button.x + button.w)), Math.max(button.y, Math.min(py, button.y + button.h))] as const;
    const [bx, by] = nearestOnButton(CENTER.x, CENTER.y);
    const toPlatter = Math.hypot(bx - CENTER.x, by - CENTER.y) - PLATTER_R;
    const toStartStop = button.x - 168;
    expect(toPlatter).toBeGreaterThan(0); // not overlapping
    expect(toPlatter).toBeLessThan(toStartStop);
    expect(button.y + button.h).toBeLessThan(DECK_H);
    expect(button.x + button.w).toBeLessThan(DECK_W);
  });
});

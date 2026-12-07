import { cyclicOffset, shortestDelta, sleevePose, swipeBand, wrapIndex, TRANSIT_LIFT } from "@/components/crate/physics";
import { useSettings } from "@/stores/settings";

describe("cyclic crate pose model (both renderers)", () => {
  const n = 29;
  it("puts the active record at the front and wraps indices", () => {
    expect(cyclicOffset(0, 0, n)).toBe(0);
    expect(cyclicOffset(1, 0, n)).toBe(1);
    // The last record sits at the end of the transit path (−1), which is the back of the stack.
    expect(cyclicOffset(n - 1, 0, n)).toBe(-1);
    expect(sleevePose(n - 1, 0, n).depth).toBeCloseTo(sleevePose(n - 1, 1e-9, n).depth, 3);
    expect(wrapIndex(-1, n)).toBe(n - 1);
    expect(wrapIndex(n, n)).toBe(0);
    expect(shortestDelta(n - 1, 0, n)).toBe(1); // NEXT from the last record goes forward, not a lap back
    expect(shortestDelta(0, n - 1, n)).toBe(-1);
  });
  it("sends a swiped record to the back: lifted clear mid-swipe, landing exactly on the back pose", () => {
    const front = sleevePose(0, 0, n);
    const mid = sleevePose(0, 0.5, n); // record 0 half way through its swipe
    const landed = sleevePose(0, 1, n); // swipe finished: record 0 is now the last of the stack
    const back = sleevePose(0, -(n - 1) - 1e-9, n); // the same record standing n − 1 places back
    expect(front.depth).toBe(0);
    expect(mid.lift).toBeGreaterThan(TRANSIT_LIFT * 0.9);
    expect(landed.depth).toBeCloseTo(back.depth, 6);
    expect(landed.tilt).toBeCloseTo(back.tilt, 6);
    expect(landed.lift).toBeCloseTo(back.lift, 6);
    // Continuous just either side of the wrap point.
    const a = sleevePose(0, 1 - 1e-6, n);
    expect(Math.abs(a.depth - landed.depth)).toBeLessThan(1e-3);
    expect(Math.abs(a.lift - landed.lift)).toBeLessThan(1e-3);
  });
  it("lets a drag cover at most one record (with a small elastic overshoot)", () => {
    expect(swipeBand(0.6)).toBe(0.6);
    expect(swipeBand(3)).toBeLessThanOrEqual(1.25);
    expect(swipeBand(-3)).toBeGreaterThanOrEqual(-1.25);
  });
});

describe("display defaults", () => {
  it("default to the 3D crate, full motion and varispeed audio", () => {
    const s = useSettings.getInitialState();
    expect(s.visualQuality).toBe("high");
    expect(s.reducedMotion).toBe("off");
    expect(s.varispeedDemoAudio).toBe(true);
  });
});

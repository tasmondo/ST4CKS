import { render, screen, fireEvent, act } from "@testing-library/react";
import { useState } from "react";
import { PitchFader } from "@/components/turntable/PitchFader";
import { Turntable } from "@/components/turntable/Turntable";
import { SaveReleaseButton, SaveTrackButton } from "@/components/release/SaveButtons";
import { usePlayback } from "@/stores/playback";
import { useCollection } from "@/stores/collection";
import { emptyCollection } from "@/features/collections/logic";
import { Cr4tesDB, setDB } from "@/lib/offline/db";
import { release } from "./fixtures";

function Harness() {
  const [v, setV] = useState(0);
  return <PitchFader value={v} onChange={(x) => setV(Math.round(Math.max(-8, Math.min(8, x)) * 10) / 10)} top={0} height={100} left={0} width={10} />;
}

describe("PitchFader (keyboard access, UX-09)", () => {
  it("exposes slider semantics and responds to arrow, shift, home/end keys", () => {
    render(<Harness />);
    const s = screen.getByRole("slider");
    expect(s).toHaveAttribute("aria-valuemin", "-8");
    expect(s).toHaveAttribute("aria-valuemax", "8");
    fireEvent.keyDown(s, { key: "ArrowUp" });
    expect(s).toHaveAttribute("aria-valuenow", "0.1");
    fireEvent.keyDown(s, { key: "ArrowUp", shiftKey: true });
    expect(s).toHaveAttribute("aria-valuenow", "1.1");
    fireEvent.keyDown(s, { key: "End" });
    expect(Math.abs(Number(s.getAttribute("aria-valuenow")))).toBe(8);
  });
});

describe("Turntable controls (UI-05, UI-12, UX-12)", () => {
  beforeEach(() => {
    usePlayback.setState((s) => ({ deck: { ...s.deck, release: null, track: null, phase: "empty", pitch: 0 } }));
  });
  it("start/stop is disabled without a playable demonstration track (no simulated playback)", () => {
    render(<Turntable />);
    expect(screen.getByTestId("start-stop")).toBeDisabled();
  });
  it("pitch reset restores exactly 0.0 % in both store and readout", () => {
    render(<Turntable />);
    act(() => usePlayback.getState().setPitch(5.37));
    expect(screen.getByTestId("pitch-readout")).toHaveTextContent("+5.4%");
    fireEvent.click(screen.getByTestId("pitch-reset"));
    expect(Object.is(usePlayback.getState().deck.pitch, 0)).toBe(true);
    expect(screen.getByTestId("pitch-readout")).toHaveTextContent("0.0%");
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "0");
  });
  it("has one speed button (33⅓), no cue lever, no readiness LED, and the marking on three lines without a model number", () => {
    const { container } = render(<Turntable />);
    expect(screen.getByTestId("speed-33")).toBeInTheDocument();
    expect(screen.queryByTestId("speed-45")).toBeNull();
    expect(screen.queryByTestId("cue-lever")).toBeNull();
    expect(container.textContent).not.toMatch(/DD-1|\bCUE\b/);
    const marking = container.querySelector('[data-testid="deck-marking"]')!;
    expect([...marking.querySelectorAll("tspan")].map((t) => t.textContent)).toEqual(["QUARTZ", "DIRECT", "DRIVE"]);
    // The only LEDs left are inside the start/stop, speed and pitch-reset buttons.
    for (const led of container.querySelectorAll(".led")) expect(led.closest("button")).not.toBeNull();
  });
  it("has no Technics branding or 'MOTOR CONTROL' text", () => {
    const { container } = render(<Turntable />);
    expect(container.textContent).not.toMatch(/technics|motor control/i);
    expect(container.innerHTML).not.toMatch(/technics/i);
  });
});

describe("Save buttons show partial saves", () => {
  beforeEach(() => {
    setDB(new Cr4tesDB(`c-${Math.random()}`));
    useCollection.setState({ data: emptyCollection(), hydrated: true, error: null, syncTarget: "device" });
  });
  it("shows '2 of 4' after saving two tracks, and whole release after saving the release", async () => {
    const r = release("relUI", 4);
    render(
      <>
        <SaveTrackButton release={r} track={r.tracks[0]!} />
        <SaveTrackButton release={r} track={r.tracks[1]!} />
        <SaveReleaseButton release={r} />
      </>,
    );
    expect(screen.getByTestId("release-save-status")).toHaveTextContent("Not in your collection");
    await act(async () => fireEvent.click(screen.getByTestId("save-track-A1")));
    await act(async () => fireEvent.click(screen.getByTestId("save-track-A2")));
    expect(screen.getByTestId("release-save-status")).toHaveTextContent("2 of 4 tracks saved");
    expect(screen.getByTestId("save-track-A1")).toHaveAttribute("aria-pressed", "true");
    await act(async () => fireEvent.click(screen.getByTestId("save-release")));
    expect(screen.getByTestId("release-save-status")).toHaveTextContent("All 4 tracks saved");
  });
});

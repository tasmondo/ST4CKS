"use client";
/**
 * The CR4TES DD-1 virtual turntable.
 *
 * Fixed-view hybrid rendering: stationary SVG chassis, compositor-rotated
 * platter/strobe, slipmat and vinyl layers, a stationary reflection layer,
 * a tonearm that pivots about its fixed bearing, and real HTML controls.
 *
 * Mechanics are driven by one requestAnimationFrame loop that reads the
 * authoritative media clock (HTMLAudioElement.currentTime) and writes
 * transforms directly to DOM nodes — React never re-renders per frame.
 */
import { useEffect, useRef, useState } from "react";
import { usePlayback } from "@/stores/playback";
import { useSettings } from "@/stores/settings";
import { useMotionPreference, useResolvedQuality } from "@/lib/hooks/preferences";
import { getAudio, markLoaded, setCue, togglePlay } from "@/lib/playback/engine";
import {
  angleForProgress,
  CENTER,
  DECK_H,
  DECK_W,
  degreesPerSecond,
  PIVOT,
  PLATTER_R,
  progressFrom,
  RECORD_R,
  REST_ANGLE_DEG,
  RPM_33,
  RPM_45,
  SLIPMAT_R,
  stepMotor,
  type MotorState,
} from "@/lib/turntable/geometry";
import { ArmRestClip, Chassis, PlatterArt, SlipmatArt, ToneArmArt } from "./DeckArt";
import { VinylRecord } from "./VinylRecord";
import { PitchFader } from "./PitchFader";

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

function circleBox(r: number) {
  return {
    left: pct(CENTER.x - r, DECK_W),
    top: pct(CENTER.y - r, DECK_H),
    width: pct(2 * r, DECK_W),
    height: pct(2 * r, DECK_H),
  } as const;
}

declare global {
  interface Window {
    __CR4TES_DECK__?: { platterAngle: number; armAngle: number; lift: number; velocity: number; motorOn: boolean };
  }
}

export function Turntable({ size = "normal" }: { size?: "normal" | "large" }) {
  const deck = usePlayback((s) => s.deck);
  const playback = usePlayback((s) => s.playback);
  const setPitch = usePlayback((s) => s.setPitch);
  const resetPitch = usePlayback((s) => s.resetPitch);
  const setDeck = usePlayback((s) => s.setDeck);
  const quality = useResolvedQuality();
  const reducedMotion = useMotionPreference();
  const varispeed = useSettings((s) => s.varispeedDemoAudio);

  const rotRefs = useRef<Array<HTMLDivElement | null>>([]);
  const armRef = useRef<HTMLDivElement>(null);
  const armShadowRef = useRef<HTMLDivElement>(null);
  const recordWrapRef = useRef<HTMLDivElement>(null);
  const lampRef = useRef<HTMLDivElement>(null);
  const motor = useRef<MotorState>({ angle: 0, velocity: 0 });
  const arm = useRef({ angle: REST_ANGLE_DEG, lift: 1 });
  const [recordVisible, setRecordVisible] = useState(false);

  // Record entering / settling / removal (visual phases).
  useEffect(() => {
    if (deck.phase === "loading" && deck.release) {
      setRecordVisible(true);
      const t = window.setTimeout(markLoaded, reducedMotion ? 0 : 700);
      return () => window.clearTimeout(t);
    }
    if (deck.phase === "loaded") setRecordVisible(true);
    if (deck.phase === "empty") setRecordVisible(false);
  }, [deck.phase, deck.release, reducedMotion]);

  // Animation loop.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { deck: d, playback: p } = usePlayback.getState();
      const audio = getAudio();
      const playing = !!audio && !audio.paused && !audio.ended && p.provider === "demo-audio";
      const mechanical = p.playbackCapabilities.mechanicalSync;
      const motorOn = playing && mechanical && d.phase !== "removing";

      // Platter / vinyl rotation (continuous angle, never reset).
      const target = motorOn ? degreesPerSecond(d.baseRpm, d.pitch) : 0;
      motor.current = stepMotor(motor.current, target, dt);
      if (!reducedMotion) {
        const tf = `rotate(${(motor.current.angle % 360).toFixed(3)}deg)`;
        for (const el of rotRefs.current) if (el) el.style.transform = tf;
      }

      // Tonearm: derived from authoritative playback progress.
      let targetAngle = REST_ANGLE_DEG;
      let targetLift = 1;
      const hasRecord = d.phase === "loaded" || d.phase === "loading";
      if (hasRecord && d.track?.playable && audio) {
        const durMs = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : d.track.durationMs;
        const posMs = audio.currentTime * 1000;
        const progress = progressFrom(posMs, durMs);
        if (audio.ended) {
          targetAngle = REST_ANGLE_DEG;
        } else if (playing) {
          targetAngle = angleForProgress(progress);
          targetLift = 0;
        } else if (posMs > 0) {
          targetAngle = angleForProgress(progress); // paused: hold position
          targetLift = 1;
        }
      }
      const a = arm.current;
      const diff = targetAngle - a.angle;
      if (reducedMotion || Math.abs(diff) < 0.02) a.angle = targetAngle;
      else {
        // Fast cue movement, otherwise follows the groove exactly.
        const k = playing && Math.abs(diff) < 0.6 ? 1 : 1 - Math.exp(-dt * 7);
        a.angle += diff * k;
      }
      // Only lower once the arm has reached its position.
      const wantLift = Math.abs(targetAngle - a.angle) > 0.5 ? 1 : targetLift;
      a.lift += (wantLift - a.lift) * (reducedMotion ? 1 : 1 - Math.exp(-dt * 10));
      if (armRef.current) armRef.current.style.transform = `rotate(${a.angle.toFixed(3)}deg) scale(${(1 + a.lift * 0.012).toFixed(4)})`;
      if (armShadowRef.current) {
        const off = 6 + a.lift * 14;
        armShadowRef.current.style.transform = `translate(${(off * 0.6).toFixed(2)}px, ${off.toFixed(2)}px) rotate(${a.angle.toFixed(3)}deg)`;
        armShadowRef.current.style.opacity = String(0.5 - a.lift * 0.18);
      }
      if (lampRef.current) lampRef.current.style.opacity = motorOn || d.phase !== "empty" ? "1" : "0.35";
      window.__CR4TES_DECK__ = { platterAngle: motor.current.angle, armAngle: a.angle, lift: a.lift, velocity: motor.current.velocity, motorOn };
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [reducedMotion]);

  const canPlay = !!deck.track?.playable && deck.phase !== "removing";
  const isPlaying = playback.isPlaying;
  const rpmLabel = deck.baseRpm === RPM_45 ? "45" : "33⅓";

  return (
    <div
      className={`deck relative w-full select-none ${size === "large" ? "max-w-[1100px]" : ""}`}
      style={{ aspectRatio: `${DECK_W} / ${DECK_H}` }}
      data-testid="turntable"
      data-quality={quality}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      role="group"
      aria-label={`Turntable. ${deck.release ? `Loaded: ${deck.release.artists.join(" & ")} – ${deck.release.title}${deck.track ? `, track ${deck.track.position} ${deck.track.title}` : ""}.` : "No record loaded."} ${isPlaying ? "Playing" : "Stopped"} at ${rpmLabel} RPM, pitch ${deck.pitch.toFixed(1)}%.`}
    >
      <div className="deck-shadow absolute inset-[2%] rounded-[3%]" aria-hidden="true" />
      <Chassis quality={quality} />

      {/* Strobe lamp glow (illuminates the rim near the lamp) */}
      <div ref={lampRef} aria-hidden="true" className="deck-lamp pointer-events-none absolute rounded-full" style={{ left: pct(58 - 46, DECK_W), top: pct(612 - 46, DECK_H), width: pct(92, DECK_W), height: pct(92, DECK_H) }} />

      {/* Rotating platter + strobe */}
      <div ref={(el) => { rotRefs.current[0] = el; }} className="rot absolute rounded-full" style={circleBox(PLATTER_R)} aria-hidden="true">
        <PlatterArt quality={quality} />
      </div>
      {/* Stationary platter rim highlight */}
      <div className="platter-sheen pointer-events-none absolute rounded-full" style={circleBox(PLATTER_R)} aria-hidden="true" />
      {/* Slipmat */}
      <div ref={(el) => { rotRefs.current[1] = el; }} className="rot absolute rounded-full" style={circleBox(SLIPMAT_R)} aria-hidden="true">
        <SlipmatArt quality={quality} />
      </div>

      {/* Record: wrapper animates load/remove, inner rotates */}
      <div
        ref={recordWrapRef}
        className={`record-wrap absolute rounded-full ${recordVisible && deck.phase !== "removing" ? "record-in" : "record-out"}`}
        style={circleBox(RECORD_R)}
        data-testid="vinyl"
        data-loaded={deck.phase === "loaded" ? "true" : "false"}
        aria-hidden="true"
      >
        {deck.release && (
          <div ref={(el) => { rotRefs.current[2] = el; }} className="rot record-shadow h-full w-full rounded-full">
            <VinylRecord release={deck.release} track={deck.track} quality={quality} />
          </div>
        )}
        {deck.release && <div className="vinyl-sheen pointer-events-none absolute inset-0 rounded-full" />}
      </div>

      {/* Spindle (stationary centre of rotation) */}
      <div className="spindle pointer-events-none absolute rounded-full" style={{ left: pct(CENTER.x - 5, DECK_W), top: pct(CENTER.y - 5, DECK_H), width: pct(10, DECK_W), height: pct(10, DECK_H) }} aria-hidden="true" />

      {/* Tonearm shadow + arm (rotate about the fixed pivot) */}
      <div ref={armShadowRef} className="arm-layer arm-shadow pointer-events-none absolute inset-0" style={{ transformOrigin: `${pct(PIVOT.x, DECK_W)} ${pct(PIVOT.y, DECK_H)}` }} aria-hidden="true">
        <ToneArmArt shadow />
      </div>
      <div ref={armRef} data-testid="tonearm" className="arm-layer pointer-events-none absolute inset-0" style={{ transformOrigin: `${pct(PIVOT.x, DECK_W)} ${pct(PIVOT.y, DECK_H)}`, transform: `rotate(${REST_ANGLE_DEG}deg)` }} aria-hidden="true">
        <ToneArmArt />
      </div>
      <ArmRestClip />

      {/* ---------------- Controls ---------------- */}
      <button
        type="button"
        className="deck-btn deck-focus start-stop absolute"
        style={{ left: pct(40, DECK_W), top: pct(690, DECK_H), width: pct(128, DECK_W), height: pct(62, DECK_H) }}
        onClick={() => togglePlay()}
        disabled={!canPlay}
        aria-pressed={isPlaying}
        data-testid="start-stop"
        title={canPlay ? (isPlaying ? "Stop" : "Start") : "Load a playable demonstration track to start"}
      >
        <span className="sr-only">{isPlaying ? "Stop playback" : "Start playback"}</span>
        <span aria-hidden="true" className="start-stop-face">
          <span className={`led ${isPlaying ? "led-on" : ""}`} />
        </span>
      </button>

      {([[RPM_33, "33⅓", 270], [RPM_45, "45", 334]] as const).map(([rpm, label, x]) => (
        <button
          key={label}
          type="button"
          className="deck-btn deck-focus speed-btn absolute"
          style={{ left: pct(x - 27, DECK_W), top: pct(753, DECK_H), width: pct(54, DECK_W), height: pct(26, DECK_H) }}
          aria-pressed={deck.baseRpm === rpm}
          aria-label={`${label} RPM visual platter speed`}
          data-testid={`speed-${label === "45" ? "45" : "33"}`}
          onClick={() => setDeck({ baseRpm: rpm })}
        >
          <span aria-hidden="true" className="speed-face">
            <span className={`led led-sm ${deck.baseRpm === rpm ? "led-amber" : ""}`} />
            <span className="speed-mark">{label}</span>
          </span>
        </button>
      ))}

      {/* Cue lever: raise/lower arm (pause / resume) */}
      <button
        type="button"
        className="deck-focus cue-lever absolute"
        style={{ left: pct(864, DECK_W), top: pct(590, DECK_H), width: pct(30, DECK_W), height: pct(56, DECK_H) }}
        onClick={() => setCue(isPlaying)}
        disabled={!canPlay}
        aria-label={isPlaying ? "Cue: raise tonearm (pause)" : "Cue: lower tonearm (play)"}
        data-testid="cue-lever"
      >
        <span aria-hidden="true" className={`cue-knob ${isPlaying ? "cue-down" : "cue-up"}`} />
      </button>

      {/* Pitch reset + readout */}
      <button
        type="button"
        className="deck-btn deck-focus pitch-reset absolute"
        style={{ left: pct(906, DECK_W), top: pct(398, DECK_H), width: pct(48, DECK_W), height: pct(30, DECK_H) }}
        onClick={() => resetPitch()}
        aria-label="Reset pitch to exactly 0%"
        data-testid="pitch-reset"
      >
        <span aria-hidden="true" className={`led led-sm ${deck.pitch === 0 ? "led-green" : ""}`} />
      </button>
      <div aria-live="polite" className="pitch-readout absolute font-mono" style={{ left: pct(890, DECK_W), top: pct(352, DECK_H), width: pct(80, DECK_W), height: pct(36, DECK_H) }} data-testid="pitch-readout">
        {deck.pitch > 0 ? "+" : deck.pitch < 0 ? "−" : "±"}
        {Math.abs(deck.pitch).toFixed(1)}%
      </div>
      <PitchFader value={deck.pitch} onChange={setPitch} top={(460 / DECK_H) * 100} height={(272 / DECK_H) * 100} left={(914 / DECK_W) * 100} width={(32 / DECK_W) * 100} />

      {/* Power / readiness indicator */}
      <div className="absolute flex items-center gap-[0.6cqw]" style={{ left: pct(186, DECK_W), top: pct(744, DECK_H) }} aria-hidden="true">
        <span className={`led led-sm ${deck.phase === "loaded" ? (canPlay ? "led-green" : "led-amber") : ""}`} />
      </div>

      <p className="sr-only" aria-live="polite">
        {playback.error ?? (deck.phase === "loaded" && deck.track && !deck.track.playable ? "This track has no playable audio in this mode." : "")}
      </p>
      {varispeed ? null : <span className="sr-only">Pitch and speed controls change only the visual platter speed.</span>}
    </div>
  );
}

"use client";
/**
 * Physical-style vertical pitch fader. One authoritative value (store pitch):
 * cap position, readout and platter speed are all derived from it.
 * Orientation follows professional decks: "+" toward the front (bottom).
 */
import { useCallback, useRef } from "react";
import { PITCH_RANGE, quantisePitch } from "@/lib/turntable/geometry";

interface Props {
  value: number;
  onChange: (v: number) => void;
  /** Slot geometry as % of the deck box. */
  top: number;
  height: number;
  left: number;
  width: number;
}

export function PitchFader({ value, onChange, top, height, left, width }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const valueFromPointer = useCallback((clientY: number) => {
    const el = trackRef.current;
    if (!el) return value;
    const r = el.getBoundingClientRect();
    const t = (clientY - r.top) / r.height; // 0 top … 1 bottom
    return quantisePitch((t - 0.5) * 2 * PITCH_RANGE);
  }, [value]);

  const onPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    (e.currentTarget as HTMLElement).focus();
    onChange(valueFromPointer(e.clientY));
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
    onChange(valueFromPointer(e.clientY));
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const big = e.shiftKey ? 1 : 0.1;
    let next: number | null = null;
    switch (e.key) {
      case "ArrowUp":
      case "ArrowRight":
        next = value + big;
        break;
      case "ArrowDown":
      case "ArrowLeft":
        next = value - big;
        break;
      case "PageUp":
        next = value + 1;
        break;
      case "PageDown":
        next = value - 1;
        break;
      case "Home":
        next = -PITCH_RANGE;
        break;
      case "End":
        next = PITCH_RANGE;
        break;
    }
    if (next !== null) {
      e.preventDefault();
      onChange(quantisePitch(next));
    }
  };

  // Cap centre: 0 → exactly the middle of the slot.
  const capPct = 50 + (value / PITCH_RANGE) * 50;
  const label = value === 0 ? "0 percent" : `${value > 0 ? "plus" : "minus"} ${Math.abs(value).toFixed(1)} percent`;

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label="Pitch (visual platter speed)"
      aria-orientation="vertical"
      aria-valuemin={-PITCH_RANGE}
      aria-valuemax={PITCH_RANGE}
      aria-valuenow={value}
      aria-valuetext={label}
      data-testid="pitch-fader"
      data-value={value}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
      className="deck-focus absolute cursor-ns-resize touch-none rounded-md"
      style={{ top: `${top}%`, height: `${height}%`, left: `${left}%`, width: `${width}%` }}
    >
      <div
        data-testid="pitch-cap"
        className="pitch-cap pointer-events-none absolute left-1/2 w-[160%] -translate-x-1/2 -translate-y-1/2"
        style={{ top: `${capPct}%` }}
      >
        <div className="pitch-cap-line" />
      </div>
    </div>
  );
}

"use client";
import Link from "next/link";
import { Turntable } from "@/components/turntable/Turntable";
import { DeckPanel } from "./DeckPanel";
import { usePlayback } from "@/stores/playback";

export function TurntablePage() {
  const release = usePlayback((s) => s.deck.release);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Turntable</h1>
          <p className="text-sm text-ink-muted">Direct-drive deck. 33⅓ RPM = 1.8 s per revolution; pitch ±8% changes the platter speed.</p>
        </div>
        {!release && (
          <Link className="btn btn-amber" href="/">
            Pick a record from the crate
          </Link>
        )}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
        <Turntable size="large" />
        <div className="flex flex-col gap-4">
          <DeckPanel />
          <div className="bench rounded-xl p-4 text-sm text-ink-muted">
            <h2 className="tag text-alloy">Controls</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Start/Stop plays or pauses the record; the platter spins up and brakes like a direct-drive motor, and the tonearm lowers onto the record when it starts and lifts, holding its place, when it stops.</li>
              <li>The arm position follows the track&rsquo;s progress across the record.</li>
              <li>The platter turns at 33⅓ RPM.</li>
              <li>Pitch: drag the fader, or focus it and use ↑/↓ (0.1%), Shift+↑/↓ (1%), Home/End. The reset button returns exactly to 0.0%. With varispeed on (Settings), pitch also changes the playback speed.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

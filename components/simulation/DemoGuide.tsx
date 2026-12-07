"use client";
/** Guided checklist of everything the demo can do, with progress from this browser's state, plus a full reset. */
import Link from "next/link";
import { useState } from "react";
import { useSimulation, SIMULATION_STORAGE_KEY } from "@/stores/simulation";
import { useCollection } from "@/stores/collection";
import { getDB } from "@/lib/offline/db";
import { SimulatedBadge } from "./SimulatedBadge";

interface Step {
  id: string;
  title: string;
  body: string;
  href: string;
  cta: string;
  done?: boolean;
  simulated?: boolean;
}

export function DemoGuide({ account, musicService, admin }: { account: boolean; musicService: boolean; admin: boolean }) {
  const sim = useSimulation();
  const saved = useCollection((s) => Object.keys(s.data.releases).length + Object.keys(s.data.tracks).length);
  const [resetDone, setResetDone] = useState(false);

  const steps: Step[] = [
    { id: "browse", title: "Dig through this week's crate", body: "Swipe, scroll or use the arrow keys to send each sleeve to the back, then filter by genre or shop. INFO shows a record's tracks, label and the shops that recommended it; PLAY puts it on the deck.", href: "/", cta: "Open Discover" },
    { id: "play", title: "Play a record on the turntable", body: "Load a record, start the motor, ride the pitch fader and drop the needle anywhere. The deck follows the demo audio exactly.", href: "/turntable", cta: "Open the turntable" },
    { id: "save", title: "Save records and tracks", body: "Save from the inspector or the deck. Your collection works offline and exports to CSV or JSON.", href: "/collection", cta: "Open collection", done: saved > 0 },
    { id: "archive", title: "Browse earlier weeks", body: "Every week has its own crate, published Mondays at 09:00 UK time.", href: "/archive", cta: "Open archive" },
  ];
  if (account) steps.push({ id: "account", title: "Sign in to a demo account", body: "Imports your device collection, then syncs each change to a simulated cloud copy through the same offline outbox a real account uses.", href: "/auth", cta: "Sign in", done: !!sim.account, simulated: true });
  if (musicService) {
    steps.push({ id: "connect", title: "Connect the simulated music service", body: "Shows the consent step and scopes the real Spotify integration would request.", href: "/settings#sim-ms-h", cta: "Open settings", done: sim.music.connected, simulated: true });
    steps.push({ id: "export", title: "Export a crate as a playlist", body: "Use “Export playlist” on Discover. The production matching model decides auto, review or no match for each track; unmatched releases stay in the crate.", href: "/", cta: "Export", done: Object.keys(sim.exports).length > 0, simulated: true });
    steps.push({ id: "reexport", title: "Try exporting the same week again", body: "A second export never creates a duplicate. After “Simulate an edit” in Settings, CR4TES refuses to overwrite your changes.", href: "/settings#sim-ms-h", cta: "Open library", done: sim.playlists.some((p) => p.editedAt), simulated: true });
  }
  if (admin) {
    steps.push({ id: "review", title: "Work the review queue", body: "Approve or dismiss unclear classifications, conflicting dates and low-confidence matches.", href: "/admin?tab=review", cta: "Open review queue", done: Object.keys(sim.admin.review).length > 0, simulated: true });
    steps.push({ id: "ingest", title: "Toggle a source and run ingestion", body: "Switch a shop's source off on the Sources tab, then run ingestion and watch the crates change. The real pipeline runs; nothing is saved.", href: "/admin?tab=runs", cta: "Open ingestion", done: sim.admin.runs.length > 0, simulated: true });
    steps.push({ id: "publish", title: "Preview and republish a crate", body: "See every score component and why releases were excluded, then republish to bump the crate version.", href: "/admin?tab=publishing", cta: "Open publishing", done: sim.admin.publishes.length > 0, simulated: true });
  }
  const done = steps.filter((s) => s.done).length;
  const tracked = steps.filter((s) => s.done !== undefined).length;

  async function reset() {
    sim.reset();
    try {
      localStorage.removeItem(SIMULATION_STORAGE_KEY);
      sessionStorage.removeItem("cr4tes.crate-positions");
      await useCollection.getState().clearAll();
      await getDB().outbox.clear();
    } catch {
      /* storage unavailable */
    }
    setResetDone(true);
  }

  return (
    <>
      <p className="text-sm text-ink-muted" data-testid="demo-progress">
        {done} of {tracked} tracked steps done in this browser.
      </p>
      <ol className="flex flex-col gap-3" data-testid="demo-steps">
        {steps.map((s, i) => (
          <li key={s.id} className="bench flex flex-col gap-2 rounded-xl p-4 sm:flex-row sm:items-start sm:justify-between" data-step={s.id} data-done={s.done ? "true" : "false"}>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-alloy">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="text-base font-semibold text-sleeve">{s.title}</h3>
                {s.simulated && <SimulatedBadge />}
                {s.done && <span className="tag rounded border border-status/50 px-1.5 py-0.5 text-status">Done</span>}
              </div>
              <p className="mt-1 text-sm text-ink-muted">{s.body}</p>
            </div>
            <Link className="btn btn-sm shrink-0 self-start" href={s.href}>
              {s.cta}
            </Link>
          </li>
        ))}
      </ol>
      <section className="rounded-xl border border-[#4a3a2e] p-4" aria-labelledby="reset-h">
        <h3 id="reset-h" className="text-base font-semibold">
          Reset the demo
        </h3>
        <p className="mt-1 text-sm text-ink-muted">Clears your saved records, the demo account, the simulated library and admin decisions from this browser. Display settings are kept.</p>
        <button type="button" className="btn btn-sm mt-3" onClick={reset} data-testid="demo-reset">
          Reset demo
        </button>
        {resetDone && (
          <p role="status" className="mt-2 text-sm text-amber">
            Demo reset.
          </p>
        )}
      </section>
    </>
  );
}

"use client";
import { useSettings, type MotionPref, type VisualQuality } from "@/stores/settings";
import { useCollection } from "@/stores/collection";
import { useState } from "react";

export function SettingsForm() {
  const s = useSettings();
  const clearAll = useCollection((c) => c.clearAll);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <section aria-labelledby="disp-h" className="bench rounded-xl p-4">
        <h2 id="disp-h" className="text-lg font-semibold">
          Display & motion
        </h2>
        <fieldset className="mt-3">
          <legend className="text-sm text-ink-muted">Visual quality</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {(["auto", "high", "low"] as VisualQuality[]).map((q) => (
              <label key={q} className="btn btn-sm cursor-pointer has-[:checked]:border-amber has-[:checked]:text-amber">
                <input type="radio" name="quality" value={q} checked={s.visualQuality === q} onChange={() => s.set({ visualQuality: q })} className="sr-only" data-testid={`quality-${q}`} />
                {q === "auto" ? "Automatic" : q === "high" ? "High (3D crate)" : "Low (lighter crate)"}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="mt-4">
          <legend className="text-sm text-ink-muted">Animation</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {(["system", "on", "off"] as MotionPref[]).map((m) => (
              <label key={m} className="btn btn-sm cursor-pointer has-[:checked]:border-amber has-[:checked]:text-amber">
                <input type="radio" name="motion" value={m} checked={s.reducedMotion === m} onChange={() => s.set({ reducedMotion: m })} className="sr-only" />
                {m === "system" ? "Follow system" : m === "on" ? "Reduce motion" : "Full motion"}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-4 flex items-start gap-2 text-sm">
          <input type="checkbox" checked={s.varispeedDemoAudio} onChange={(e) => s.set({ varispeedDemoAudio: e.target.checked })} className="mt-1 accent-[#cd764b]" />
          <span>
            Varispeed demonstration audio
            <span className="block text-xs text-ink-muted">Pitch fader changes the demo audio speed and pitch together, as on a real deck.</span>
          </span>
        </label>
      </section>
      <section aria-labelledby="data-h" className="bench rounded-xl p-4">
        <h2 id="data-h" className="text-lg font-semibold">
          Your data
        </h2>
        <p className="mt-1 text-sm text-ink-muted">Your collection and preferences are stored in this browser. Export from the Collection page.</p>
        {confirm ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm">Delete every saved record and track on this device?</span>
            <button
              type="button"
              className="btn btn-sm border-[#7a3b2a] text-[#f3c3ae]"
              onClick={async () => {
                await clearAll();
                setConfirm(false);
              }}
            >
              Delete collection
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirm(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn-sm mt-3" onClick={() => setConfirm(true)}>
            Clear device collection…
          </button>
        )}
      </section>
    </>
  );
}

"use client";
/**
 * Simulated music-service connection (demo mode, when Spotify isn't
 * configured): a consent step listing the scopes the real integration would
 * request, a simulated library of exported playlists, and controls to edit or
 * delete a playlist "in the service" so the re-export rules can be seen.
 */
import { useRef } from "react";
import { useSimulation } from "@/stores/simulation";
import { SimulatedBadge } from "./SimulatedBadge";

export function SimMusicServiceCard({ scopes }: { scopes: string[] }) {
  const music = useSimulation((s) => s.music);
  const playlists = useSimulation((s) => s.playlists);
  const connect = useSimulation((s) => s.connectMusic);
  const disconnect = useSimulation((s) => s.disconnectMusic);
  const edit = useSimulation((s) => s.editPlaylist);
  const remove = useSimulation((s) => s.deletePlaylist);
  const account = useSimulation((s) => s.account);
  const consent = useRef<HTMLDialogElement>(null);

  return (
    <section aria-labelledby="sim-ms-h" className="bench rounded-xl border border-[#3d3452] p-4" data-testid="sim-music-card">
      <div className="flex items-center gap-2">
        <h2 id="sim-ms-h" className="text-lg font-semibold">
          Simulated music service
        </h2>
        <SimulatedBadge />
      </div>
      <p className="mt-1 text-sm text-ink-muted">
        A stand-in for the Spotify integration, which isn&rsquo;t configured here. It runs the real matching model and export rules against a generated catalogue in this browser. No account is contacted and no audio is involved.
      </p>
      {music.connected ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-sm" role="status" data-testid="sim-music-status">
            Connected as <strong className="text-sleeve">{music.displayName}</strong>
          </p>
          <button type="button" className="btn btn-sm btn-ghost" onClick={disconnect} data-testid="sim-music-disconnect">
            Disconnect
          </button>
        </div>
      ) : (
        <div className="mt-3">
          <button type="button" className="btn btn-sm" onClick={() => consent.current?.showModal()} data-testid="sim-music-connect">
            Connect simulated service
          </button>
        </div>
      )}

      <dialog ref={consent} aria-labelledby="sim-consent-h" className="m-auto w-[min(92vw,460px)] rounded-xl border border-[#3d3452] bg-[#16171a] p-5 text-sleeve backdrop:bg-black/60" data-testid="sim-consent">
        <form
          method="dialog"
          onSubmit={(e) => {
            const v = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
            if (v === "allow") connect(account?.displayName ?? "Demo listener");
          }}
        >
          <div className="flex items-center gap-2">
            <h3 id="sim-consent-h" className="text-lg font-semibold">
              Allow CR4TES to use your account?
            </h3>
            <SimulatedBadge />
          </div>
          <p className="mt-2 text-sm text-ink-muted">This is the consent step the real integration would show. CR4TES would be able to:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            <li>read your profile name</li>
            <li>search the catalogue to match crate tracks</li>
            <li>create and update private playlists it made</li>
          </ul>
          <p className="mt-2 font-mono text-[11px] text-alloy">Scopes: {scopes.join(" ")}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn btn-sm btn-ghost" value="cancel">
              Cancel
            </button>
            <button className="btn btn-sm btn-amber" value="allow" data-testid="sim-consent-allow">
              Allow
            </button>
          </div>
        </form>
      </dialog>

      <h3 className="mt-5 text-sm font-semibold">Playlists in the simulated library</h3>
      {playlists.length === 0 ? (
        <p className="mt-1 text-sm text-ink-muted">None yet. Export a crate from Discover or a crate page.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2" data-testid="sim-playlists">
          {playlists.map((p) => (
            <li key={p.id} id={`playlist-${p.id}`} className="rounded-lg border border-[#2a2d30] p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-sm text-sleeve">{p.name}</div>
                  <div className="text-xs text-ink-muted">
                    {p.tracks.length} tracks · private · snapshot <span className="font-mono">{p.snapshotId}</span>
                    {p.editedAt && " · edited in the service"}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-sm" onClick={() => edit(p.id)} disabled={p.tracks.length === 0} data-testid={`sim-edit-${p.id}`}>
                    Simulate an edit
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => remove(p.id)}>
                    Delete
                  </button>
                </div>
              </div>
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer text-alloy">Tracks</summary>
                <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-ink-muted">
                  {p.tracks.map((t) => (
                    <li key={t.uri}>
                      {t.name} — {t.artists.join(", ")}
                    </li>
                  ))}
                </ol>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

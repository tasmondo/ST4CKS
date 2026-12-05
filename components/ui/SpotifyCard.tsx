const NOTICES: Record<string, string> = {
  connected: "Spotify connected.",
  disconnected: "Spotify disconnected and stored tokens deleted.",
  denied: "Spotify authorisation was cancelled.",
  error: "Spotify connection failed. Please try again.",
  unavailable: "Spotify is not configured on this server.",
};

export function SpotifyCard({ state, detail, notice }: { state: string; detail: string; notice: string | null }) {
  const configured = state !== "awaiting_configuration" && state !== "disabled_flag";
  return (
    <section aria-labelledby="sp-h" className="bench rounded-xl p-4">
      <h2 id="sp-h" className="text-lg font-semibold">
        Spotify
      </h2>
      {notice && NOTICES[notice] && (
        <p role="status" className="mt-2 text-sm text-amber">
          {NOTICES[notice]}
        </p>
      )}
      <p className="mt-1 text-sm text-ink-muted">
        Optional. Used only to match crate tracks to Spotify and export a private playlist named &ldquo;CR4TES — Weekly Digs — [week]&rdquo;. Spotify audio is never downloaded, cached, or used to drive the turntable.
      </p>
      <p className="mt-2 text-xs text-alloy">{detail}</p>
      <div className="mt-3 flex gap-2">
        {configured ? (
          <>
            <a className="btn btn-sm" href="/api/spotify/login">
              Connect Spotify
            </a>
            <form action="/api/spotify/disconnect" method="post">
              <button className="btn btn-sm btn-ghost" type="submit">
                Disconnect
              </button>
            </form>
          </>
        ) : (
          <button type="button" className="btn btn-sm" disabled aria-describedby="sp-why">
            Connect Spotify
          </button>
        )}
      </div>
      {!configured && (
        <p id="sp-why" className="mt-2 text-xs text-alloy">
          Unavailable: Spotify credentials are not configured for this deployment (see docs/spotify.md).
        </p>
      )}
    </section>
  );
}

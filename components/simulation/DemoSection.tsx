import { DemoGuide } from "./DemoGuide";

/**
 * The demo-mode section of Settings: what is demonstration data, what is
 * simulated, the guided checklist and reset. The header's "Demo" label links
 * here; the rest of the app carries no other demo labelling.
 */
export function DemoSection({ sim, standalone = false }: { sim: { account: boolean; musicService: boolean; admin: boolean }; standalone?: boolean }) {
  return (
    <section id="demo" aria-labelledby="demo-h" className="flex scroll-mt-20 flex-col gap-4" data-testid="demo-section">
      <div>
        <h2 id="demo-h" className="text-lg font-semibold">
          Demo mode
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          This deployment runs in demo mode. Every shop, label, artist, release and post is fictional; the crates are real output of the CR4TES discovery pipeline, run over those fictional sources, and all audio is original synthesised material. Services that need accounts or credentials (the account and its sync, the music service and its playlist export, and admin actions) are simulated in your browser. Nothing is sent to Spotify, Instagram, Supabase or any shop, and published crates are never altered.
        </p>
        {standalone && (
          <p className="mt-2 text-sm text-ink-muted" data-testid="standalone-note">
            This is the standalone build: the whole app, including the discovery pipeline behind &ldquo;Run ingestion&rdquo;, runs in this page with no server.
          </p>
        )}
      </div>
      <DemoGuide account={sim.account} musicService={sim.musicService} admin={sim.admin} />
    </section>
  );
}

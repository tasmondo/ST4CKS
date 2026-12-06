import { DemoGuide } from "./DemoGuide";

export function DemoGuidePage({ sim, standalone = false }: { sim: { account: boolean; musicService: boolean; admin: boolean }; standalone?: boolean }) {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Demo guide</h1>
        <p className="mt-2 text-sm text-ink-muted">
          This deployment runs in demo mode. The crates are real output of the CR4TES discovery pipeline, run over fictional shops and posts, with original synthesised audio. Services that need accounts or credentials are simulated in your browser and marked <em>Simulated</em>. Nothing is sent to Spotify, Instagram, Supabase or any shop.
        </p>
        {standalone && (
          <p className="mt-2 text-sm text-ink-muted" data-testid="standalone-note">
            This is the standalone build: the whole app, including the discovery pipeline behind &ldquo;Run ingestion&rdquo;, runs in this page with no server.
          </p>
        )}
      </div>
      <DemoGuide account={sim.account} musicService={sim.musicService} admin={sim.admin} />
    </div>
  );
}

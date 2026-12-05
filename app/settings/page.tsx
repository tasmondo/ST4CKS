import Link from "next/link";
import { getIntegrationStatus, getSimulation, flags } from "@/lib/config/env";
import { spotifyScopes } from "@/providers/spotify/pkce";
import { SimMusicServiceCard } from "@/components/simulation/SimMusicServiceCard";
import { SettingsForm } from "@/components/ui/SettingsForm";
import { IntegrationList } from "@/components/ui/IntegrationList";
import { SpotifyCard } from "@/components/ui/SpotifyCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const status = getIntegrationStatus();
  const sp = await searchParams;
  const spotify = status.integrations.find((i) => i.key === "spotify")!;
  const sim = getSimulation();
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
      <SettingsForm />
      <SpotifyCard state={spotify.state} detail={spotify.detail} notice={sp.spotify ?? null} />
      {sim.musicService && <SimMusicServiceCard scopes={spotifyScopes({ playback: flags.spotifyPlayback })} />}
      {sim.enabled && (
        <p className="text-sm text-ink-muted">
          Demo mode: see the <Link className="underline" href="/demo">demo guide</Link> for everything you can try, and to reset the demo.
        </p>
      )}
      <section aria-labelledby="int-h">
        <h2 id="int-h" className="text-lg font-semibold">
          Integration status
        </h2>
        <p className="text-sm text-ink-muted">Reported by the server. Nothing listed as awaiting configuration is active.</p>
        <IntegrationList items={status.integrations} />
      </section>
    </div>
  );
}

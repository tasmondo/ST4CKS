import { SettingsForm } from "@/components/ui/SettingsForm";
import { IntegrationList } from "@/components/ui/IntegrationList";
import { SpotifyCard } from "@/components/ui/SpotifyCard";
import { SimMusicServiceCard } from "@/components/simulation/SimMusicServiceCard";
import { DemoSection } from "@/components/simulation/DemoSection";

type Integration = { key: string; name: string; state: string; detail: string };

export function SettingsScreen({ integrations, notice, simulation, scopes, standalone = false }: { integrations: Integration[]; notice: string | null; simulation: { enabled: boolean; account: boolean; musicService: boolean; admin: boolean }; scopes: string[]; standalone?: boolean }) {
  const spotify = integrations.find((i) => i.key === "spotify")!;
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
      <SettingsForm />
      <SpotifyCard state={spotify.state} detail={spotify.detail} notice={notice} />
      {simulation.musicService && <SimMusicServiceCard scopes={scopes} />}
      <section aria-labelledby="int-h">
        <h2 id="int-h" className="text-lg font-semibold">
          Integration status
        </h2>
        <p className="text-sm text-ink-muted">{standalone ? "This standalone build has no server, so nothing is configured: nothing listed as awaiting configuration is active." : "Reported by the server. Nothing listed as awaiting configuration is active."}</p>
        <IntegrationList items={integrations} />
      </section>
      {simulation.enabled && <DemoSection sim={simulation} standalone={standalone} />}
    </div>
  );
}

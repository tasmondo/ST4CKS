import { getIntegrationStatus } from "@/lib/config/env";
import { SettingsForm } from "@/components/ui/SettingsForm";
import { IntegrationList } from "@/components/ui/IntegrationList";
import { SpotifyCard } from "@/components/ui/SpotifyCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const status = getIntegrationStatus();
  const sp = await searchParams;
  const spotify = status.integrations.find((i) => i.key === "spotify")!;
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
      <SettingsForm />
      <SpotifyCard state={spotify.state} detail={spotify.detail} notice={sp.spotify ?? null} />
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

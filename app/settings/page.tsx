import { getIntegrationStatus, getSimulation, flags } from "@/lib/config/env";
import { spotifyScopes } from "@/providers/spotify/pkce";
import { SettingsScreen } from "@/components/ui/SettingsScreen";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return <SettingsScreen integrations={getIntegrationStatus().integrations} notice={sp.spotify ?? null} simulation={getSimulation()} scopes={spotifyScopes({ playback: flags.spotifyPlayback })} />;
}

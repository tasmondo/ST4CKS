import "server-only";
import { flags, serverConfig } from "@/lib/config/env";

export function spotifyAvailable(): boolean {
  const s = serverConfig.spotify;
  return !!(s.clientId && s.clientSecret && serverConfig.tokenEncryptionKey && (flags.spotifyMatching || flags.spotifyExport));
}

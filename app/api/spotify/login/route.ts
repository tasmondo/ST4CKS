import { NextResponse } from "next/server";
import { flags, serverConfig } from "@/lib/config/env";
import { spotifyAvailable } from "@/lib/auth/spotify-config";
import { buildAuthorizeUrl, codeChallengeS256, createCodeVerifier, randomString, spotifyScopes } from "@/providers/spotify/pkce";
import { storePkce } from "@/lib/auth/spotify-session";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!spotifyAvailable()) return NextResponse.redirect(new URL("/settings?spotify=unavailable", req.url));
  const verifier = createCodeVerifier();
  const state = randomString(24);
  await storePkce({ verifier, state });
  const s = serverConfig.spotify;
  return NextResponse.redirect(buildAuthorizeUrl({ clientId: s.clientId!, redirectUri: s.redirectUri, state, challenge: await codeChallengeS256(verifier), scopes: spotifyScopes({ playback: flags.spotifyPlayback }) }));
}

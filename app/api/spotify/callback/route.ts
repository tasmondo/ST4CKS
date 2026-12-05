import { NextResponse } from "next/server";
import { serverConfig } from "@/lib/config/env";
import { spotifyAvailable } from "@/lib/auth/spotify-config";
import { exchangeCode } from "@/providers/spotify/client";
import { storeSpotifyTokens, takePkce } from "@/lib/auth/spotify-session";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (s: string) => NextResponse.redirect(new URL(`/settings?spotify=${s}`, req.url));
  if (!spotifyAvailable()) return back("unavailable");
  if (url.searchParams.get("error")) return back("denied");
  const pkce = await takePkce();
  const code = url.searchParams.get("code");
  if (!pkce || !code || url.searchParams.get("state") !== pkce.state) return back("error");
  try {
    const s = serverConfig.spotify;
    const tokens = await exchangeCode({ code, verifier: pkce.verifier, clientId: s.clientId!, clientSecret: s.clientSecret, redirectUri: s.redirectUri });
    await storeSpotifyTokens(tokens);
    return back("connected");
  } catch {
    return back("error");
  }
}

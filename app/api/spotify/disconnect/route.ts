import { NextResponse } from "next/server";
import { clearSpotify } from "@/lib/auth/spotify-session";

/** SP-03: removes the encrypted Spotify credentials (and any pending PKCE state). Same-origin only. */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  await clearSpotify();
  return NextResponse.redirect(new URL("/settings?spotify=disconnected", req.url), 303);
}

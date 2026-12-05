import { NextResponse } from "next/server";
import { clearSpotify } from "@/lib/auth/spotify-session";

export async function POST(req: Request) {
  await clearSpotify();
  return NextResponse.redirect(new URL("/settings?spotify=disconnected", req.url), 303);
}

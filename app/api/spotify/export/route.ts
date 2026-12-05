import { NextResponse } from "next/server";
import { z } from "zod";
import { flags, serverConfig } from "@/lib/config/env";
import { spotifyAvailable } from "@/lib/auth/spotify-config";
import { readSpotifyTokens, storeSpotifyTokens } from "@/lib/auth/spotify-session";
import { SpotifyClient, SpotifyError } from "@/providers/spotify/client";
import { exportPlaylist } from "@/features/playlists/export";
import { playlistName } from "@/features/playlists/candidates";
import { getCatalogRepository } from "@/lib/database";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ weekId: z.string().regex(/^\d{4}-W\d{2}$/), includeReview: z.boolean().optional() });

export async function POST(req: Request) {
  if (!spotifyAvailable() || !flags.spotifyExport) return NextResponse.json({ error: "Spotify playlist export is not configured on this server." }, { status: 503 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const tokens = await readSpotifyTokens();
  if (!tokens) return NextResponse.json({ error: "Connect Spotify first." }, { status: 401 });
  const repo = getCatalogRepository();
  const crate = await repo.getCrate(parsed.data.weekId);
  if (!crate) return NextResponse.json({ error: "Unknown week." }, { status: 404 });
  const client = new SpotifyClient({ clientId: serverConfig.spotify.clientId!, clientSecret: serverConfig.spotify.clientSecret, tokens, onTokens: storeSpotifyTokens });
  // Export exactly the pipeline's ranked playlist candidates (caps already applied).
  const releases = new Map(crate.releases.map((r) => [r.id, r]));
  const candidates = (await repo.getPlaylistCandidates(parsed.data.weekId)).flatMap((p) => {
    const r = releases.get(p.releaseId);
    const t = r?.tracks.find((x) => x.recordingId === p.recordingId);
    return r && t ? [{ recordingId: t.recordingId, local: { title: t.title, version: t.version, artists: t.artists, durationMs: t.durationMs, isrc: t.isrc, releaseTitle: r.title } }] : [];
  });
  try {
    const report = await exportPlaylist({
      name: playlistName(crate.week.label),
      description: `Weekly digs from UK independent record shops, via CR4TES (${crate.week.id}).`,
      candidates,
      includeReview: parsed.data.includeReview,
      port: {
        search: (q) => client.searchTracks(q, 5),
        createPlaylist: async (name, description) => {
          const p = await client.createPlaylist(name, description, false);
          return { id: p.id, url: p.external_urls.spotify };
        },
        addItems: (id, uris) => client.addItems(id, uris),
        getSnapshot: (id) => client.getSnapshot(id),
      },
    });
    return NextResponse.json(report);
  } catch (e) {
    const status = e instanceof SpotifyError && e.status ? e.status : 502;
    return NextResponse.json({ error: e instanceof SpotifyError ? e.message : "Playlist export failed." }, { status });
  }
}

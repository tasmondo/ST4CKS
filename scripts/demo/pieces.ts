/**
 * Ten original pieces composed for the first ten releases in the current
 * week's crate (one lead track each). scripts/run-demo-ingestion.ts links
 * them by genre; scripts/generate-audio.ts renders them (style id = file
 * name). Durations are the catalogue durations of those lead tracks.
 */
export interface CratePiece {
  id: string;
  bpm: number;
  durationMs: number;
  /** Genre ids this piece suits, best first. */
  tags: string[];
}

export const CRATE_PIECES: CratePiece[] = [
  { id: "circuit-glide", bpm: 128, durationMs: 112_000, tags: ["detroit-electro", "electro"] },
  { id: "harbour-drive", bpm: 130, durationMs: 118_000, tags: ["techno", "disco", "hypnotic-techno"] },
  { id: "slow-tide", bpm: 92, durationMs: 124_000, tags: ["downtempo", "trip-hop"] },
  { id: "acid-lantern", bpm: 124, durationMs: 116_000, tags: ["acid-house", "acid"] },
  { id: "organ-bassline", bpm: 136, durationMs: 108_000, tags: ["bassline", "nu-disco", "speed-garage"] },
  { id: "breakneck", bpm: 170, durationMs: 110_000, tags: ["drum-and-bass", "jungle"] },
  { id: "halfstep-fog", bpm: 140, durationMs: 112_000, tags: ["dubstep", "grime"] },
  { id: "shiver-funk", bpm: 130, durationMs: 114_000, tags: ["uk-funky", "afro-house"] },
  { id: "garden-house", bpm: 123, durationMs: 120_000, tags: ["house", "deep-house", "garage-house"] },
  { id: "lowlight", bpm: 84, durationMs: 126_000, tags: ["downtempo", "ambient"] },
];

/** Picks an unused piece for a release: the first whose tags match one of its genres, else the first unused. */
export function pieceFor(genres: string[], used: Set<string>): CratePiece {
  const free = CRATE_PIECES.filter((p) => !used.has(p.id));
  if (!free.length) throw new Error("all crate pieces are already used");
  for (const g of genres) {
    const hit = free.find((p) => p.tags.includes(g));
    if (hit) return hit;
  }
  return free[0]!;
}

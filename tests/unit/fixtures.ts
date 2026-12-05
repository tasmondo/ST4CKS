import type { ReleaseView, TrackView } from "@/types/view";

export function track(i: number, over: Partial<TrackView> = {}): TrackView {
  return { id: `rt${i}`, recordingId: `rec${i}`, position: ["A1", "A2", "B1", "B2", "C1"][i - 1] ?? `X${i}`, side: null, title: `Track ${i}`, version: null, artists: ["Test Artist"], durationMs: 300000 + i, isrc: null, playable: i === 1, audioUrl: i === 1 ? "/demo-audio/techno.mp3" : null, bpm: null, ...over };
}

export function release(id = "rel1", n = 4, over: Partial<ReleaseView> = {}): ReleaseView {
  return {
    id,
    title: `Release ${id}`,
    artists: ["Test Artist"],
    label: { name: "Test Label", style: null },
    catalogueNumber: "TL001",
    barcode: null,
    releaseDate: "2026-11-20",
    releaseDatePrecision: "day",
    releaseType: "ep",
    format: "12in",
    edition: null,
    genres: [{ id: "techno", name: "Techno" }],
    artwork: { front: null, back: null, dominant: null },
    tracks: Array.from({ length: n }, (_, i) => track(i + 1, { id: `${id}-rt${i + 1}`, recordingId: `${id}-rec${i + 1}` })),
    recommendations: [],
    origin: "demo",
    crate: null,
    ...over,
  };
}

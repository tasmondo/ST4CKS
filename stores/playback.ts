"use client";
/**
 * Playback + turntable state.
 *
 * `playback` follows the provider-independent playback contract (spec §76)
 * and is written ONLY by the active provider (the demo audio engine).
 * `deck` holds the visual/mechanical state (RPM, pitch, loaded record) and
 * is written by user controls. Animation frames never write to this store.
 */
import { create } from "zustand";
import type { PlaybackCapabilities, PlaybackState } from "@/types/domain";
import type { ReleaseView, TrackView } from "@/types/view";
import { quantisePitch, RPM_33 } from "@/lib/turntable/geometry";

export const NO_CAPABILITIES: PlaybackCapabilities = { play: false, pause: false, seek: false, volume: false, nextPrevious: false, mechanicalSync: false, varispeed: false };
export const DEMO_CAPABILITIES: PlaybackCapabilities = { play: true, pause: true, seek: true, volume: true, nextPrevious: true, mechanicalSync: true, varispeed: true };

export type LoadPhase = "empty" | "loading" | "loaded" | "removing";

export interface DeckState {
  release: ReleaseView | null;
  track: TrackView | null;
  phase: LoadPhase;
  baseRpm: number;
  pitch: number;
  /** Arm raised via the cue lever while paused. */
  cueRaised: boolean;
  volume: number;
}

interface Store {
  playback: PlaybackState;
  deck: DeckState;
  setPlayback: (patch: Partial<PlaybackState>) => void;
  setDeck: (patch: Partial<DeckState>) => void;
  setPitch: (p: number) => void;
  resetPitch: () => void;
}

export const initialPlayback: PlaybackState = {
  activeTrackId: null,
  activeReleaseId: null,
  durationMs: null,
  positionMs: 0,
  isPlaying: false,
  isBuffering: false,
  isReady: false,
  playbackCapabilities: NO_CAPABILITIES,
  lastUpdatedAt: 0,
  provider: "none",
  error: null,
};

export const usePlayback = create<Store>()((set) => ({
  playback: initialPlayback,
  deck: { release: null, track: null, phase: "empty", baseRpm: RPM_33, pitch: 0, cueRaised: false, volume: 0.85 },
  setPlayback: (patch) => set((s) => ({ playback: { ...s.playback, ...patch, lastUpdatedAt: Date.now() } })),
  setDeck: (patch) => set((s) => ({ deck: { ...s.deck, ...patch } })),
  // Single authoritative pitch value; the fader, readout and motor all derive from it.
  setPitch: (p) => set((s) => ({ deck: { ...s.deck, pitch: quantisePitch(p) } })),
  resetPitch: () => set((s) => ({ deck: { ...s.deck, pitch: 0 } })),
}));

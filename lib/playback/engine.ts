"use client";
/**
 * Demonstration audio provider. Owns the single HTMLAudioElement; its media
 * clock is the authoritative playback position for the turntable (spec §76).
 * Only genuine, independently licensed/original demo audio is played here —
 * never Spotify audio.
 */
import { usePlayback, DEMO_CAPABILITIES, initialPlayback } from "@/stores/playback";
import { useSettings } from "@/stores/settings";
import type { ReleaseView, TrackView } from "@/types/view";
import { visualRpm } from "@/lib/turntable/geometry";

let audio: HTMLAudioElement | null = null;
let subscribed = false;

function sync(extra: Partial<ReturnType<typeof usePlayback.getState>["playback"]> = {}) {
  if (!audio) return;
  const durationMs = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : usePlayback.getState().deck.track?.durationMs ?? null;
  usePlayback.getState().setPlayback({
    positionMs: audio.currentTime * 1000,
    durationMs,
    isPlaying: !audio.paused && !audio.ended,
    ...extra,
  });
}

function applyRate() {
  if (!audio) return;
  const { deck } = usePlayback.getState();
  const vari = useSettings.getState().varispeedDemoAudio;
  const rate = vari ? visualRpm(deck.baseRpm, deck.pitch) / deck.baseRpm : 1;
  // Varispeed: pitch and tempo change together, like a real deck.
  audio.preservesPitch = !vari;
  audio.playbackRate = rate;
}

export function getAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!audio) {
    audio = new Audio();
    audio.preload = "metadata";
    audio.crossOrigin = "anonymous";
    audio.volume = usePlayback.getState().deck.volume;
    const on = (ev: string, fn: () => void) => audio!.addEventListener(ev, fn);
    on("loadedmetadata", () => sync({ isReady: true }));
    on("canplay", () => sync({ isReady: true, isBuffering: false }));
    on("play", () => sync());
    on("playing", () => sync({ isBuffering: false }));
    on("pause", () => sync());
    on("seeked", () => sync());
    on("timeupdate", () => sync());
    on("waiting", () => sync({ isBuffering: true }));
    on("stalled", () => sync({ isBuffering: true }));
    on("ended", () => {
      sync({ isPlaying: false });
      // Configured completion behaviour: stop and return the arm to rest.
      usePlayback.getState().setDeck({ cueRaised: false });
    });
    on("error", () => sync({ isPlaying: false, isBuffering: false, error: "This demonstration recording could not be played. Check your connection and try again." }));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") sync();
    });
    if (!subscribed) {
      subscribed = true;
      usePlayback.subscribe((s, prev) => {
        if (s.deck.pitch !== prev.deck.pitch || s.deck.baseRpm !== prev.deck.baseRpm) applyRate();
        if (s.deck.volume !== prev.deck.volume && audio) audio.volume = s.deck.volume;
      });
      useSettings.subscribe((s, prev) => {
        if (s.varispeedDemoAudio !== prev.varispeedDemoAudio) applyRate();
      });
    }
  }
  return audio;
}

/** Load a record onto the deck and cue a track (no autoplay). */
export function loadTrack(release: ReleaseView, track: TrackView) {
  const store = usePlayback.getState();
  const a = getAudio();
  const sameRelease = store.deck.release?.id === release.id;
  if (a) {
    a.pause();
    if (track.playable && track.audioUrl) {
      a.src = track.audioUrl;
      a.load();
    } else {
      a.removeAttribute("src");
      a.load();
    }
  }
  store.setDeck({ release, track, phase: sameRelease && store.deck.phase === "loaded" ? "loaded" : "loading", cueRaised: false });
  store.setPlayback({
    ...initialPlayback,
    activeTrackId: track.id,
    activeReleaseId: release.id,
    durationMs: track.durationMs,
    provider: track.playable ? "demo-audio" : "none",
    playbackCapabilities: track.playable ? DEMO_CAPABILITIES : { ...DEMO_CAPABILITIES, play: false, pause: false, seek: false, mechanicalSync: false },
    error: track.playable ? null : null,
  });
  applyRate();
}

/** Called by the deck once the record has visually settled on the platter. */
export function markLoaded() {
  const s = usePlayback.getState();
  if (s.deck.phase === "loading") s.setDeck({ phase: "loaded" });
}

export async function play(): Promise<void> {
  const a = getAudio();
  const { deck, playback } = usePlayback.getState();
  if (!a || !deck.track?.playable || !playback.playbackCapabilities.play) return;
  if (a.ended) a.currentTime = 0;
  usePlayback.getState().setDeck({ cueRaised: false, phase: "loaded" });
  try {
    await a.play();
    usePlayback.getState().setPlayback({ error: null });
    // Ask the service worker to keep this demo recording for offline listening.
    const url = deck.track.audioUrl;
    if (url && typeof navigator !== "undefined" && navigator.serviceWorker?.controller) navigator.serviceWorker.controller.postMessage({ type: "CACHE_AUDIO", url });
  } catch (e) {
    const name = e instanceof DOMException ? e.name : "";
    usePlayback.getState().setPlayback({
      isPlaying: false,
      error: name === "NotAllowedError" ? "Your browser blocked playback. Press Start again to play." : "Playback failed. Try again, or choose another demonstration track.",
    });
  }
}

export function pause() {
  getAudio()?.pause();
}

export function togglePlay() {
  const a = getAudio();
  if (!a) return;
  if (a.paused || a.ended) void play();
  else pause();
}

export function seekTo(ms: number) {
  const a = getAudio();
  const { playback } = usePlayback.getState();
  if (!a || !playback.playbackCapabilities.seek) return;
  const dur = Number.isFinite(a.duration) ? a.duration : (playback.durationMs ?? 0) / 1000;
  a.currentTime = Math.max(0, Math.min(dur - 0.05, ms / 1000));
  sync();
}

export function stepTrack(delta: 1 | -1) {
  const { deck } = usePlayback.getState();
  if (!deck.release || !deck.track) return;
  const tracks = deck.release.tracks;
  const i = tracks.findIndex((t) => t.id === deck.track!.id);
  const next = tracks[i + delta];
  if (!next) return;
  const wasPlaying = usePlayback.getState().playback.isPlaying;
  loadTrack(deck.release, next);
  usePlayback.getState().setDeck({ phase: "loaded" });
  if (wasPlaying && next.playable) void play();
}

export function removeRecord() {
  const a = getAudio();
  a?.pause();
  usePlayback.getState().setDeck({ phase: "removing", cueRaised: false });
  window.setTimeout(() => {
    const st = usePlayback.getState();
    if (st.deck.phase !== "removing") return;
    if (a) {
      a.removeAttribute("src");
      a.load();
    }
    st.setDeck({ release: null, track: null, phase: "empty" });
    st.setPlayback({ ...initialPlayback });
  }, 650);
}

export function setVolume(v: number) {
  usePlayback.getState().setDeck({ volume: Math.max(0, Math.min(1, v)) });
}

export function setCue(raised: boolean) {
  const { playback } = usePlayback.getState();
  if (raised && playback.isPlaying) pause();
  usePlayback.getState().setDeck({ cueRaised: raised });
  if (!raised && !playback.isPlaying && usePlayback.getState().deck.track?.playable) void play();
}

"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type VisualQuality = "auto" | "high" | "low";
/** "on" reduces motion, "off" is full motion, "system" follows the OS setting. */
export type MotionPref = "system" | "on" | "off";

interface SettingsState {
  visualQuality: VisualQuality;
  reducedMotion: MotionPref;
  /** Apply visual pitch to demonstration audio playback rate (demo audio only). */
  varispeedDemoAudio: boolean;
  timezoneDisplay: string;
  genrePreferences: string[];
  shopFilters: string[];
  playlistOptIn: boolean;
  onboardingSeen: boolean;
  set: (patch: Partial<Omit<SettingsState, "set">>) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      visualQuality: "high",
      reducedMotion: "off",
      varispeedDemoAudio: true,
      timezoneDisplay: "Europe/London",
      genrePreferences: [],
      shopFilters: [],
      playlistOptIn: false,
      onboardingSeen: false,
      set: (patch) => set(patch),
    }),
    {
      name: "cr4tes.settings",
      version: 2,
      // v2 changed the defaults to high quality (3D crate), full motion and varispeed audio.
      migrate: (persisted, version) => {
        const s = (persisted ?? {}) as Partial<SettingsState>;
        return version < 2 ? { ...s, visualQuality: "high", reducedMotion: "off", varispeedDemoAudio: true } : s;
      },
    },
  ),
);

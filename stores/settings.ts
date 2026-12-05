"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type VisualQuality = "auto" | "high" | "low";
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
      visualQuality: "auto",
      reducedMotion: "system",
      varispeedDemoAudio: false,
      timezoneDisplay: "Europe/London",
      genrePreferences: [],
      shopFilters: [],
      playlistOptIn: false,
      onboardingSeen: false,
      set: (patch) => set(patch),
    }),
    { name: "cr4tes.settings", version: 1 },
  ),
);

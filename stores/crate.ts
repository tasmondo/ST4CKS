"use client";
/** Crate browsing positions (per crate) — restored after inspection or navigation. */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface CrateStore {
  positions: Record<string, number>;
  setPosition: (key: string, index: number) => void;
}

export const useCrateStore = create<CrateStore>()(
  persist(
    (set) => ({
      positions: {},
      setPosition: (key, index) => set((s) => (s.positions[key] === index ? s : { positions: { ...s.positions, [key]: index } })),
    }),
    { name: "cr4tes.crate-positions", storage: createJSONStorage(() => sessionStorage) },
  ),
);

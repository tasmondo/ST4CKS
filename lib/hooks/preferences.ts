"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useSettings } from "@/stores/settings";

function subscribeMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** True when motion should be reduced (user setting overrides the OS preference). */
export function useMotionPreference(): boolean {
  const pref = useSettings((s) => s.reducedMotion);
  const system = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
  return pref === "on" ? true : pref === "off" ? false : system;
}

let webglCache: boolean | null = null;
export function detectWebGL(): boolean {
  if (webglCache !== null) return webglCache;
  if (typeof window === "undefined") return false;
  if (new URLSearchParams(window.location.search).get("renderer") === "fallback") return (webglCache = false);
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return (webglCache = false);
    const lose = gl.getExtension("WEBGL_lose_context");
    lose?.loseContext();
    webglCache = true;
  } catch {
    webglCache = false;
  }
  return webglCache;
}

/** Resolved rendering quality for SVG/CSS layers. */
export function useResolvedQuality(): "high" | "low" {
  const q = useSettings((s) => s.visualQuality);
  const [auto, setAuto] = useState<"high" | "low">("high");
  useEffect(() => {
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const cores = navigator.hardwareConcurrency ?? 8;
    setAuto((mem !== undefined && mem < 4) || cores < 4 ? "low" : "high");
  }, []);
  return q === "auto" ? auto : q;
}

/** Which crate renderer to use: WebGL 3D or the 2.5D CSS fallback. */
export function useCrateRenderer(): "webgl" | "css" | null {
  const q = useSettings((s) => s.visualQuality);
  const [r, setR] = useState<"webgl" | "css" | null>(null);
  useEffect(() => {
    setR(q !== "low" && detectWebGL() ? "webgl" : "css");
  }, [q]);
  return r;
}

export function useHydrated(): boolean {
  const [h, setH] = useState(false);
  useEffect(() => setH(true), []);
  return h;
}

/**
 * Hash routing for the standalone build. App paths (as the shared components
 * write them, e.g. "/crates/2026-W48" or "/admin?tab=runs") map to plain
 * "#name" hashes made of letters, digits and hyphens, which is all the
 * artifact viewer passes through.
 */
import { useSyncExternalStore } from "react";

export interface Route {
  view: "discover" | "crate" | "archive" | "release" | "turntable" | "collection" | "settings" | "account" | "admin" | "not-found";
  week?: string;
  releaseId?: string;
  tab?: string;
}

const SIMPLE: Record<string, string> = { "/archive": "archive", "/turntable": "turntable", "/collection": "collection", "/settings": "preferences", "/auth": "account" };
const SIMPLE_BACK = Object.fromEntries(Object.entries(SIMPLE).map(([p, h]) => [h, p]));

/** "/release/rel_abc?x#frag" → { hash: "release-abc", fragment: "frag" }. External links return null. */
export function pathToHash(href: string): { hash: string; fragment: string | null } | null {
  if (/^[a-z]+:/i.test(href) || href.startsWith("//")) return null;
  if (href.startsWith("#")) return { hash: href.slice(1), fragment: null };
  const [beforeFrag, fragment = null] = href.split("#", 2) as [string, string?];
  const [path, query = ""] = beforeFrag.split("?", 2) as [string, string?];
  const q = new URLSearchParams(query);
  let m: RegExpExecArray | null;
  if (path === "/" || path === "") return { hash: "discover", fragment };
  if (SIMPLE[path]) return { hash: SIMPLE[path]!, fragment };
  // The demo guide lives in Settings.
  if (path === "/demo") return { hash: "preferences", fragment: "demo" };
  if ((m = /^\/crates\/(\d{4}-W\d{2})$/.exec(path))) return { hash: `crate-${m[1]}`, fragment };
  if ((m = /^\/release\/rel_([0-9a-z]+)$/i.exec(path))) return { hash: `release-${m[1]}`, fragment };
  if (path === "/admin") {
    const tab = q.get("tab") ?? "sources";
    const week = q.get("week");
    return { hash: `admin-${tab}${week ? `-${week}` : ""}`, fragment };
  }
  return { hash: "discover", fragment };
}

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, "");
  let m: RegExpExecArray | null;
  if (h === "" || h === "discover") return { view: "discover" };
  if (h === "demo-guide") return { view: "settings" }; // older links: the demo guide is now in Settings
  if (SIMPLE_BACK[h]) {
    const p = SIMPLE_BACK[h]!;
    return { view: ({ "/archive": "archive", "/turntable": "turntable", "/collection": "collection", "/settings": "settings", "/auth": "account" } as const)[p as "/archive"] };
  }
  if ((m = /^crate-(\d{4}-W\d{2})$/.exec(h))) return { view: "crate", week: m[1] };
  if ((m = /^release-([0-9a-z]+)$/i.exec(h))) return { view: "release", releaseId: `rel_${m[1]}` };
  if ((m = /^admin-([a-z]+)(?:-(\d{4}-W\d{2}))?$/.exec(h))) return { view: "admin", tab: m[1], week: m[2] };
  return { view: "not-found" };
}

/** The app path a route corresponds to (for the shared nav's active state). */
export function routePath(r: Route): string {
  switch (r.view) {
    case "discover":
      return "/";
    case "crate":
      return `/crates/${r.week}`;
    case "release":
      return `/release/${r.releaseId}`;
    case "admin":
      return "/admin";
    case "settings":
      return "/settings";
    case "account":
      return "/auth";
    case "not-found":
      return "/404";
    default:
      return `/${r.view}`;
  }
}

function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}
export function useHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash, () => "");
}

/** Element id to scroll to after the next navigation (from links like "/settings#sim-ms-h"). */
export let pendingFragment: string | null = null;
export function setPendingFragment(f: string | null) {
  pendingFragment = f;
}

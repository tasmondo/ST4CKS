/** Deterministic text normalisation used for identity resolution. */

export function normaliseName(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/^the /, "")
    .trim()
    .replace(/\s+/g, " ");
}

const ORIGINAL_VERSIONS = new Set(["original mix", "original", "original version", "album version", ""]);

/** Normalise a mix/version string so "Original Mix" ≡ no version. */
export function normaliseVersion(v: string | null | undefined): string {
  const n = normaliseName(v ?? "");
  return ORIGINAL_VERSIONS.has(n) ? "" : n;
}

/**
 * Split "Track Title (Extended Mix)" → { title: "Track Title", version: "Extended Mix" }.
 * Only trailing bracketed segments that look like versions are treated as versions.
 */
export function splitVersion(raw: string): { title: string; version: string | null } {
  const m = /^(.*?)\s*[([]([^()[\]]*(?:mix|edit|remix|dub|version|rework|vip|instrumental|reprise|rmx|beats)[^()[\]]*)[)\]]\s*$/i.exec(
    raw.trim(),
  );
  if (!m) return { title: raw.trim(), version: null };
  return { title: m[1]!.trim(), version: m[2]!.trim() };
}

export function normaliseCatalogueNumber(c: string | null | undefined): string {
  return (c ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Small deterministic, isomorphic string hash (cyrb53) → 14-char hex. */
export function stableHash(input: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return n.toString(16).padStart(14, "0");
}

export function stableId(prefix: string, ...parts: Array<string | number | null | undefined>): string {
  return `${prefix}_${stableHash(parts.map((p) => String(p ?? "")).join("␟"))}`;
}

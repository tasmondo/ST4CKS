/**
 * Hierarchical, extensible electronic-music taxonomy (spec §29).
 * This is a working classification aid — not exhaustive, not authoritative.
 */
import type { Genre } from "@/types/domain";

type Node = { id: string; name: string; aliases?: string[]; children?: Node[] };

const TREE: Node[] = [
  {
    id: "house",
    name: "House",
    children: [
      { id: "deep-house", name: "Deep House", aliases: ["deep"] },
      { id: "tech-house", name: "Tech House" },
      { id: "acid-house", name: "Acid House", aliases: ["acid"] },
      { id: "garage-house", name: "Garage House", aliases: ["us garage", "nyc garage"] },
      { id: "progressive-house", name: "Progressive House", aliases: ["progressive"] },
    ],
  },
  {
    id: "techno",
    name: "Techno",
    children: [
      { id: "detroit-techno", name: "Detroit Techno" },
      { id: "dub-techno", name: "Dub Techno" },
      { id: "minimal", name: "Minimal", aliases: ["minimal techno", "microhouse"] },
      { id: "hypnotic-techno", name: "Hypnotic Techno", aliases: ["hypnotic"] },
      { id: "hard-techno", name: "Hard Techno", aliases: ["hard"] },
    ],
  },
  {
    id: "uk-bass-garage",
    name: "UK Bass and Garage",
    aliases: ["uk bass", "bass"],
    children: [
      { id: "uk-garage", name: "UK Garage", aliases: ["ukg", "garage"] },
      { id: "2-step", name: "2-Step", aliases: ["2step", "two step", "2 step"] },
      { id: "bassline", name: "Bassline", aliases: ["niche"] },
      { id: "uk-funky", name: "UK Funky", aliases: ["funky"] },
      { id: "dubstep", name: "Dubstep" },
    ],
  },
  {
    id: "breaks-jungle",
    name: "Breaks and Jungle",
    children: [
      { id: "breakbeat", name: "Breakbeat", aliases: ["breaks"] },
      { id: "jungle", name: "Jungle" },
      { id: "drum-and-bass", name: "Drum and Bass", aliases: ["drum & bass", "dnb", "d&b", "drum n bass"] },
      { id: "hardcore", name: "Hardcore", aliases: ["breakbeat hardcore", "uk hardcore"] },
    ],
  },
  {
    id: "electro",
    name: "Electro",
    children: [
      { id: "detroit-electro", name: "Detroit Electro" },
      { id: "electro-breaks", name: "Electro Breaks" },
      { id: "idm", name: "IDM", aliases: ["braindance"] },
    ],
  },
  {
    id: "disco-club",
    name: "Disco and Club",
    children: [
      { id: "disco", name: "Disco" },
      { id: "nu-disco", name: "Nu-Disco", aliases: ["nu disco", "nudisco"] },
      { id: "boogie", name: "Boogie" },
      { id: "italo-disco", name: "Italo Disco", aliases: ["italo"] },
      { id: "club-edits", name: "Club Edits", aliases: ["edits", "re-edits", "reworks"] },
    ],
  },
  {
    id: "experimental-downtempo",
    name: "Experimental and Downtempo",
    children: [
      { id: "ambient", name: "Ambient" },
      { id: "leftfield", name: "Leftfield", aliases: ["experimental"] },
      { id: "downtempo", name: "Downtempo", aliases: ["chill out"] },
      { id: "balearic", name: "Balearic" },
    ],
  },
];

function flatten(nodes: Node[], parentId: string | null, out: Genre[]): Genre[] {
  for (const n of nodes) {
    out.push({ id: n.id, name: n.name, parentId, aliases: n.aliases ?? [] });
    if (n.children) flatten(n.children, n.id, out);
  }
  return out;
}

export const GENRES: Genre[] = flatten(TREE, null, []);
export const GENRE_BY_ID = new Map(GENRES.map((g) => [g.id, g]));
export const TOP_LEVEL_GENRES = GENRES.filter((g) => g.parentId === null);

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9&]+/g, " ").trim();
}

/** term -> genre id, longest terms first so "deep house" wins over "house". */
const TERMS: Array<[string, string]> = GENRES.flatMap((g) =>
  [g.name, ...g.aliases].map((t) => [norm(t), g.id] as [string, string]),
).sort((a, b) => b[0].length - a[0].length);

export interface GenreMatch {
  genreId: string;
  /** "exact" = matched a canonical name, "alias" = matched an alias. */
  via: "exact" | "alias";
}

/** Find taxonomy genres mentioned in free text or tag lists. */
const COMPACT = new Map<string, string>(TERMS.map(([t, id]) => [t.replace(/[^a-z0-9]/g, ""), id]));

export function matchGenres(input: string | string[]): GenreMatch[] {
  const raw = Array.isArray(input) ? input.join(" , ") : input;
  const text = ` ${norm(raw)} `;
  const found = new Map<string, GenreMatch>();
  // Hashtags (#ukgarage, #drumandbass) are matched against compacted terms.
  for (const m of raw.matchAll(/#([A-Za-z0-9]+)/g)) {
    const id = COMPACT.get(m[1]!.toLowerCase());
    if (id && !found.has(id)) {
      const g = GENRE_BY_ID.get(id)!;
      found.set(id, { genreId: id, via: g.name.toLowerCase().replace(/[^a-z0-9]/g, "") === m[1]!.toLowerCase() ? "exact" : "alias" });
    }
  }
  let remaining = text;
  for (const [term, id] of TERMS) {
    if (!term) continue;
    const needle = ` ${term} `;
    if (remaining.includes(needle)) {
      const g = GENRE_BY_ID.get(id)!;
      const via = norm(g.name) === term ? "exact" : "alias";
      if (!found.has(id)) found.set(id, { genreId: id, via });
      remaining = remaining.split(needle).join(" ");
    }
  }
  return [...found.values()];
}

export function topLevelOf(genreId: string): string {
  let g = GENRE_BY_ID.get(genreId);
  while (g?.parentId) g = GENRE_BY_ID.get(g.parentId);
  return g?.id ?? genreId;
}

export function genreName(id: string): string {
  return GENRE_BY_ID.get(id)?.name ?? id;
}

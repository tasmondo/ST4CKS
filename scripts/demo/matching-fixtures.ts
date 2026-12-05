/**
 * Generates fixtures/matching/cases.json — 32 labelled matching scenarios.
 * Candidates are SIMULATED provider search results for fictional demo
 * recordings (ids/URIs are fabricated with an obvious "fixture" prefix);
 * they are not real Spotify catalogue entries.
 */
import { writeFileSync, mkdirSync } from "node:fs";

type C = { id: string; name: string; artists: string[]; durationMs: number | null; isrc?: string | null; albumName?: string | null; isPlayable?: boolean | null };
type Case = { id: string; description: string; local: { title: string; version?: string | null; artists: string[]; durationMs?: number | null; isrc?: string | null; releaseTitle?: string | null }; candidates: C[]; expected: { decision: "auto" | "review" | "none"; candidateId: string | null } };

const cand = (n: number, o: Omit<C, "id">): C & { uri: string } => ({ id: `fixture${String(n).padStart(3, "0")}`, uri: `spotify:track:fixture${String(n).padStart(3, "0")}`, ...o });
let n = 0;
const k = () => ++n;
const cases: Case[] = [];
const add = (c: Case) => cases.push(c);

// 1–6 ISRC
{ const a = cand(k(), { name: "Quiet Engine", artists: ["Halden Ward"], durationMs: 361000, isrc: "XXC4T2600001", albumName: "Quiet Engine EP" });
  add({ id: "M01", description: "Exact ISRC match", local: { title: "Quiet Engine", artists: ["Halden Ward"], durationMs: 362000, isrc: "XXC4T2600001", releaseTitle: "Quiet Engine EP" }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Lowland Pressure - Dub", artists: ["Mira Okafor"], durationMs: 402000, isrc: "XXC4T2600002" });
  add({ id: "M02", description: "ISRC match with provider dash-version style", local: { title: "Lowland Pressure", version: "Dub", artists: ["Mira Okafor"], durationMs: 401000, isrc: "XXC4T2600002" }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Completely Different Song", artists: ["Someone Else"], durationMs: 120000, isrc: "XXC4T2600003" });
  add({ id: "M03", description: "ISRC equal but metadata inconsistent → review", local: { title: "Signal Fires", artists: ["Tessellate"], durationMs: 389000, isrc: "XXC4T2600003" }, candidates: [a], expected: { decision: "review", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Night Bus Theory", artists: ["Corin Vale"], durationMs: 333000, isrc: "XXC4T2600004" }); const b = cand(k(), { name: "Night Bus Theory", artists: ["Corin Vale"], durationMs: 333000, isrc: "XXC4T2699999" });
  add({ id: "M04", description: "ISRC disambiguates two identical-looking candidates", local: { title: "Night Bus Theory", artists: ["Corin Vale"], durationMs: 333000, isrc: "XXC4T2600004" }, candidates: [b, a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Glasshouse", artists: ["Ines Marr"], durationMs: 298000, isrc: "xxc4t2600005" });
  add({ id: "M05", description: "ISRC case-insensitive", local: { title: "Glasshouse", artists: ["Ines Marr"], durationMs: 299000, isrc: "XXC4T2600005" }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Brick Lane Echo", artists: ["Pell & Strand"], durationMs: 344000, isrc: "XXC4T2600006", isPlayable: false });
  add({ id: "M06", description: "ISRC match but not playable in market → review", local: { title: "Brick Lane Echo", artists: ["Pell & Strand"], durationMs: 344000, isrc: "XXC4T2600006" }, candidates: [a], expected: { decision: "review", candidateId: a.id } }); }
// 7–16 metadata positives
{ const a = cand(k(), { name: "Copper Wire", artists: ["Ludo Feng"], durationMs: 375000, albumName: "Copper Wire" });
  add({ id: "M07", description: "Exact metadata, no ISRC", local: { title: "Copper Wire", artists: ["Ludo Feng"], durationMs: 375500, releaseTitle: "Copper Wire" }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Copper Wire - Original Mix", artists: ["Ludo Feng"], durationMs: 375000 });
  add({ id: "M08", description: "Original Mix ≡ untitled version", local: { title: "Copper Wire", artists: ["Ludo Feng"], durationMs: 376000 }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Café Sous-Sol", artists: ["Amélie Roux"], durationMs: 310000 });
  add({ id: "M09", description: "Diacritics normalised", local: { title: "Cafe Sous Sol", artists: ["Amelie Roux"], durationMs: 311000 }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Harbour Lights (feat. Dela Moss)", artists: ["Kestrel"], durationMs: 287000 });
  add({ id: "M10", description: "Featured artist in title", local: { title: "Harbour Lights", artists: ["Kestrel", "Dela Moss"], durationMs: 287000 }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Steppers Code - VIP", artists: ["Rook District"], durationMs: 355000 });
  add({ id: "M11", description: "VIP version agrees", local: { title: "Steppers Code (VIP)", artists: ["Rook District"], durationMs: 356000 }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "The Long Field", artists: ["The Orchard Set"], durationMs: 402000 });
  add({ id: "M12", description: "Leading 'The' ignored", local: { title: "Long Field", artists: ["Orchard Set"], durationMs: 402000 }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Salt & Iron", artists: ["Brae"], durationMs: 268000 });
  add({ id: "M13", description: "& vs and", local: { title: "Salt and Iron", artists: ["Brae"], durationMs: 269000 }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Undertow", artists: ["Noa Sefton"], durationMs: 301000 }); const b = cand(k(), { name: "Undertow - Live", artists: ["Noa Sefton"], durationMs: 340000 });
  add({ id: "M14", description: "Prefer studio version over live", local: { title: "Undertow", artists: ["Noa Sefton"], durationMs: 300000 }, candidates: [b, a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Fenland Rain - 2026 Remaster", artists: ["Juniper Holt"], durationMs: 255000 });
  add({ id: "M15", description: "Remaster of untitled version → review (different master)", local: { title: "Fenland Rain", artists: ["Juniper Holt"], durationMs: 254000 }, candidates: [a], expected: { decision: "review", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Tidal Lock (Extended Mix)", artists: ["Okon"], durationMs: 412000 });
  add({ id: "M16", description: "Extended Mix agrees", local: { title: "Tidal Lock", version: "Extended Mix", artists: ["Okon"], durationMs: 410000 }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
// 17–24 review cases
{ const a = cand(k(), { name: "Copper Wire", artists: ["Ludo Feng"], durationMs: 383000 });
  add({ id: "M17", description: "Duration off by 8s → review", local: { title: "Copper Wire", artists: ["Ludo Feng"], durationMs: 375000 }, candidates: [a], expected: { decision: "review", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Night Garden", artists: ["Selwyn"], durationMs: null });
  add({ id: "M18", description: "Unknown candidate duration", local: { title: "Night Garden", artists: ["Selwyn", "Ada Price"], durationMs: 300000 }, candidates: [a], expected: { decision: "review", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Rail Yard", artists: ["Ostra"], durationMs: 299000 }); const b = cand(k(), { name: "Rail Yard", artists: ["Ostra"], durationMs: 300000 });
  add({ id: "M19", description: "Two near-identical candidates (different URIs) → ambiguous review", local: { title: "Rail Yard", artists: ["Ostra"], durationMs: 300000 }, candidates: [a, b], expected: { decision: "review", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Mothlight - Edit", artists: ["Veer"], durationMs: 240000 });
  add({ id: "M20", description: "Local has no version, candidate is an Edit → review", local: { title: "Mothlight", artists: ["Veer"], durationMs: 241000 }, candidates: [a], expected: { decision: "review", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Sundial", artists: ["Hollis Arden"], durationMs: 318000, isPlayable: false });
  add({ id: "M21", description: "Metadata exact but unplayable → review", local: { title: "Sundial", artists: ["Hollis Arden"], durationMs: 318000 }, candidates: [a], expected: { decision: "review", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Pressure Drop Theory", artists: ["Kofi Lane"], durationMs: 344000 });
  add({ id: "M22", description: "Slight title variation", local: { title: "Pressure Drop Theories", artists: ["Kofi Lane"], durationMs: 344000 }, candidates: [a], expected: { decision: "review", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Lantern", artists: ["Mae Corrigan"], durationMs: 280000 });
  add({ id: "M23", description: "Artist spelling variant", local: { title: "Lantern", artists: ["Mae Corigan"], durationMs: 281000 }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
{ const a = cand(k(), { name: "Orbit Dub", artists: ["Kessler"], durationMs: 360000 });
  add({ id: "M24", description: "Version word inside base title (not a version)", local: { title: "Orbit Dub", artists: ["Kessler"], durationMs: 360000 }, candidates: [a], expected: { decision: "auto", candidateId: a.id } }); }
// 25–32 negatives
{ const a = cand(k(), { name: "Lowland Pressure - Remix", artists: ["Mira Okafor", "Taz Ellery"], durationMs: 405000 });
  add({ id: "M25", description: "Remix must not match original", local: { title: "Lowland Pressure", artists: ["Mira Okafor"], durationMs: 401000 }, candidates: [a], expected: { decision: "none", candidateId: null } }); }
{ const a = cand(k(), { name: "Steppers Code (Dub)", artists: ["Rook District"], durationMs: 355000 });
  add({ id: "M26", description: "Dub vs VIP mismatch", local: { title: "Steppers Code", version: "VIP", artists: ["Rook District"], durationMs: 355000 }, candidates: [a], expected: { decision: "none", candidateId: null } }); }
{ const a = cand(k(), { name: "Copper Wire", artists: ["Wire & Copper Band"], durationMs: 375000 });
  add({ id: "M27", description: "Same title, different artist", local: { title: "Copper Wire", artists: ["Ludo Feng"], durationMs: 375000 }, candidates: [a], expected: { decision: "none", candidateId: null } }); }
{ const a = cand(k(), { name: "Glass Atlas", artists: ["Ines Marr"], durationMs: 298000 });
  add({ id: "M28", description: "Same artist, different title", local: { title: "Glasshouse", artists: ["Ines Marr"], durationMs: 298000 }, candidates: [a], expected: { decision: "none", candidateId: null } }); }
add({ id: "M29", description: "No candidates", local: { title: "Unreleased Plate", artists: ["Anon"], durationMs: 300000 }, candidates: [], expected: { decision: "none", candidateId: null } });
{ const a = cand(k(), { name: "Undertow", artists: ["Noa Sefton"], durationMs: 190000 });
  add({ id: "M30", description: "Duration off by >1 min (likely radio edit/different recording)", local: { title: "Undertow", artists: ["Noa Sefton"], durationMs: 301000 }, candidates: [a], expected: { decision: "none", candidateId: null } }); }
{ const a = cand(k(), { name: "Signal Fires (Instrumental)", artists: ["Tessellate"], durationMs: 389000 });
  add({ id: "M31", description: "Instrumental must not match vocal original", local: { title: "Signal Fires", artists: ["Tessellate"], durationMs: 389000 }, candidates: [a], expected: { decision: "none", candidateId: null } }); }
{ const a = cand(k(), { name: "Karaoke Version - Harbour Lights", artists: ["Party Hits Collective"], durationMs: 287000 });
  add({ id: "M32", description: "Cover/karaoke impostor", local: { title: "Harbour Lights", artists: ["Kestrel"], durationMs: 287000 }, candidates: [a], expected: { decision: "none", candidateId: null } }); }

mkdirSync("fixtures/matching", { recursive: true });
writeFileSync("fixtures/matching/cases.json", JSON.stringify({ _comment: "SIMULATED provider search results for fictional recordings. Not real Spotify data.", cases }, null, 2) + "\n");
console.log(`wrote ${cases.length} matching cases`);

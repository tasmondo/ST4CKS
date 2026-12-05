/**
 * Original procedural sleeve artwork for fictional demonstration releases.
 * Ten distinct style families so the crate does not look like one template
 * with different colours. All output is original (generated here).
 */
import { Rng } from "./prng";

export const SLEEVE_STYLES = [
  "typographic",
  "bauhaus",
  "halftone",
  "rings",
  "stripes",
  "industrial",
  "gradient",
  "kraft",
  "contour",
  "blocks",
  "grid",
  "duotone-arc",
] as const;
export type SleeveStyle = (typeof SLEEVE_STYLES)[number];

const PALETTES: Array<[string, string, string, string]> = [
  ["#e8e2d0", "#1b1b1b", "#d0482f", "#2f5d8c"],
  ["#101418", "#e9e6dc", "#f2b134", "#5a6f73"],
  ["#2b2f6b", "#f4efe6", "#ff6a3d", "#9fb7d9"],
  ["#c9d6c3", "#22312b", "#b4492b", "#e9e1c8"],
  ["#f2d0a9", "#3a1f1d", "#d96846", "#6f8f72"],
  ["#0e0e0e", "#b9ff66", "#7a7a7a", "#f2f2f2"],
  ["#ece8e1", "#7b2d26", "#202020", "#c9a227"],
  ["#1d3b37", "#e6d6b8", "#e27d60", "#85a392"],
  ["#d9d4ce", "#3d405b", "#e07a5f", "#81b29a"],
  ["#141b2d", "#ff4f8b", "#5ce1e6", "#f5f5f5"],
  ["#f5ecd7", "#0b3954", "#bfd7ea", "#ff5a5f"],
  ["#5b4b49", "#f3e9dc", "#c08552", "#895737"],
  ["#e4e4e4", "#111111", "#888888", "#e10600"],
  ["#2e1f27", "#f4d06f", "#dd7230", "#ffffff"],
  ["#b7c4cf", "#1f2933", "#e4c59e", "#a44a3f"],
  ["#081c15", "#d8f3dc", "#52b788", "#f6aa1c"],
];

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const SANS = "IBM Plex Sans, Helvetica Neue, Arial, sans-serif";
const MONO = "IBM Plex Mono, Menlo, monospace";

export interface SleeveSpec {
  seed: number;
  style: SleeveStyle;
  artist: string;
  title: string;
  label: string;
  cat: string;
}

export function paletteFor(seed: number): [string, string, string, string] {
  return PALETTES[seed % PALETTES.length]!;
}

function grainFilter(id: string, opacity = 0.18): string {
  return `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="${opacity}"/></feComponentTransfer></filter>`;
}

export function renderSleeve(spec: SleeveSpec): string {
  const r = new Rng(spec.seed * 7919 + 13);
  const [bg, fg, a1, a2] = paletteFor(spec.seed + spec.style.length);
  const S = 600;
  const body: string[] = [];
  const defs: string[] = [];
  const artist = esc(spec.artist);
  const title = esc(spec.title);
  const label = esc(spec.label);
  const cat = esc(spec.cat);

  switch (spec.style) {
    case "typographic": {
      const words = spec.title.toUpperCase().split(/\s+/).slice(0, 3);
      body.push(`<rect width="${S}" height="${S}" fill="${bg}"/>`);
      words.forEach((w, i) => {
        const size = Math.min(180, Math.floor(560 / Math.max(3, w.length) * 1.6));
        body.push(
          `<text x="28" y="${150 + i * (size * 0.92)}" font-family="${SANS}" font-weight="700" font-size="${size}" letter-spacing="-4" fill="${i === 1 ? a1 : fg}">${esc(w)}</text>`,
        );
      });
      body.push(`<text x="30" y="560" font-family="${MONO}" font-size="20" fill="${fg}">${artist.toUpperCase()}</text>`);
      body.push(`<text x="570" y="560" text-anchor="end" font-family="${MONO}" font-size="20" fill="${fg}">${cat}</text>`);
      break;
    }
    case "bauhaus": {
      body.push(`<rect width="${S}" height="${S}" fill="${bg}"/>`);
      const n = r.int(4, 7);
      for (let i = 0; i < n; i++) {
        const c = r.pick([fg, a1, a2]);
        const kind = r.int(0, 2);
        const x = r.int(40, 520);
        const y = r.int(40, 480);
        const s = r.int(80, 260);
        if (kind === 0) body.push(`<circle cx="${x}" cy="${y}" r="${s / 2}" fill="${c}"/>`);
        else if (kind === 1) body.push(`<rect x="${x - s / 2}" y="${y - s / 4}" width="${s}" height="${s / 2}" fill="${c}" transform="rotate(${r.pick([0, 0, 45, 90])} ${x} ${y})"/>`);
        else body.push(`<path d="M${x} ${y - s / 2} L${x + s / 2} ${y + s / 2} L${x - s / 2} ${y + s / 2} Z" fill="${c}"/>`);
      }
      body.push(`<rect x="0" y="520" width="${S}" height="80" fill="${fg}"/>`);
      body.push(`<text x="24" y="570" font-family="${SANS}" font-weight="600" font-size="28" fill="${bg}">${artist} — ${title}</text>`);
      break;
    }
    case "halftone": {
      body.push(`<rect width="${S}" height="${S}" fill="${bg}"/>`);
      const cx = r.int(180, 420);
      const cy = r.int(180, 420);
      for (let y = 15; y < S; y += 22) {
        for (let x = 15; x < S; x += 22) {
          const d = Math.hypot(x - cx, y - cy);
          const rad = Math.max(0, 10 - d / 32);
          if (rad > 0.6) body.push(`<circle cx="${x}" cy="${y}" r="${rad.toFixed(1)}" fill="${a1}"/>`);
        }
      }
      body.push(`<text x="30" y="70" font-family="${SANS}" font-weight="700" font-size="44" fill="${fg}">${artist}</text>`);
      body.push(`<text x="30" y="112" font-family="${SANS}" font-size="30" fill="${fg}">${title}</text>`);
      body.push(`<text x="30" y="575" font-family="${MONO}" font-size="18" fill="${fg}">${label} · ${cat}</text>`);
      break;
    }
    case "rings": {
      body.push(`<rect width="${S}" height="${S}" fill="${bg}"/>`);
      const cx = 300 + r.int(-80, 80);
      const cy = 300 + r.int(-80, 80);
      for (let i = 0; i < 34; i++) {
        body.push(`<circle cx="${cx}" cy="${cy}" r="${12 + i * 13}" fill="none" stroke="${i % 5 === 0 ? a1 : fg}" stroke-width="${i % 5 === 0 ? 4 : 1.4}" opacity="${0.9 - i * 0.015}"/>`);
      }
      const cx2 = cx + r.int(-40, 40);
      for (let i = 0; i < 30; i++) {
        body.push(`<circle cx="${cx2}" cy="${cy + 18}" r="${10 + i * 13.6}" fill="none" stroke="${a2}" stroke-width="1" opacity="0.5"/>`);
      }
      body.push(`<rect x="24" y="24" width="260" height="70" fill="${bg}"/>`);
      body.push(`<text x="34" y="56" font-family="${MONO}" font-size="20" fill="${fg}">${artist.toUpperCase()}</text>`);
      body.push(`<text x="34" y="84" font-family="${MONO}" font-size="16" fill="${fg}">${title}</text>`);
      break;
    }
    case "stripes": {
      body.push(`<rect width="${S}" height="${S}" fill="${bg}"/>`);
      const w = r.int(14, 34);
      const angle = r.pick([-30, 30, 45, -45, 0]);
      body.push(`<g transform="rotate(${angle} 300 300)">`);
      for (let x = -400; x < 1000; x += w * 2) body.push(`<rect x="${x}" y="-400" width="${w}" height="1400" fill="${r.chance(0.15) ? a1 : fg}"/>`);
      body.push(`</g>`);
      body.push(`<rect x="60" y="210" width="480" height="180" fill="${bg}"/>`);
      body.push(`<text x="300" y="290" text-anchor="middle" font-family="${SANS}" font-weight="700" font-size="46" fill="${fg}">${title}</text>`);
      body.push(`<text x="300" y="340" text-anchor="middle" font-family="${MONO}" font-size="22" fill="${a1}">${artist}</text>`);
      break;
    }
    case "industrial": {
      body.push(`<rect width="${S}" height="${S}" fill="${bg}"/>`);
      defs.push(grainFilter("g", 0.25));
      body.push(`<rect width="${S}" height="${S}" filter="url(#g)"/>`);
      body.push(`<line x1="40" y1="300" x2="560" y2="300" stroke="${fg}" stroke-width="2"/>`);
      body.push(`<rect x="${r.int(60, 420)}" y="292" width="${r.int(30, 120)}" height="16" fill="${a1}"/>`);
      body.push(`<text x="40" y="270" font-family="${MONO}" font-size="16" fill="${fg}">${cat}</text>`);
      body.push(`<text x="40" y="340" font-family="${SANS}" font-size="24" fill="${fg}">${artist}</text>`);
      body.push(`<text x="40" y="372" font-family="${SANS}" font-size="18" fill="${fg}" opacity="0.7">${title}</text>`);
      body.push(`<text x="560" y="560" text-anchor="end" font-family="${MONO}" font-size="12" fill="${fg}" opacity="0.6">${label.toUpperCase()}</text>`);
      break;
    }
    case "gradient": {
      defs.push(`<radialGradient id="rg" cx="${r.int(20, 80)}%" cy="${r.int(20, 80)}%" r="80%"><stop offset="0" stop-color="${a1}"/><stop offset="0.55" stop-color="${a2}"/><stop offset="1" stop-color="${bg}"/></radialGradient>`);
      defs.push(grainFilter("g", 0.3));
      body.push(`<rect width="${S}" height="${S}" fill="url(#rg)"/>`);
      body.push(`<rect width="${S}" height="${S}" filter="url(#g)"/>`);
      body.push(`<text x="30" y="560" font-family="${SANS}" font-weight="300" font-size="40" fill="${fg}">${title.toLowerCase()}</text>`);
      body.push(`<text x="30" y="58" font-family="${SANS}" font-weight="600" font-size="22" fill="${fg}">${artist}</text>`);
      break;
    }
    case "kraft": {
      // Generic label company sleeve with die-cut centre hole.
      defs.push(grainFilter("g", 0.2));
      body.push(`<rect width="${S}" height="${S}" fill="#b08d61"/>`);
      body.push(`<rect width="${S}" height="${S}" filter="url(#g)"/>`);
      body.push(`<circle cx="300" cy="300" r="112" fill="#1a1714"/>`);
      body.push(`<circle cx="300" cy="300" r="98" fill="${a1}"/>`);
      body.push(`<circle cx="300" cy="300" r="7" fill="#1a1714"/>`);
      body.push(`<text x="300" y="262" text-anchor="middle" font-family="${SANS}" font-weight="700" font-size="20" fill="${fg}">${label.toUpperCase()}</text>`);
      body.push(`<text x="300" y="352" text-anchor="middle" font-family="${MONO}" font-size="14" fill="${fg}">${cat}</text>`);
      body.push(`<text x="40" y="70" font-family="${SANS}" font-weight="700" font-size="34" fill="#2b2118" opacity="0.85">${label}</text>`);
      body.push(`<text x="560" y="565" text-anchor="end" font-family="${MONO}" font-size="16" fill="#2b2118">${artist} / ${title}</text>`);
      break;
    }
    case "contour": {
      body.push(`<rect width="${S}" height="${S}" fill="${bg}"/>`);
      const f1 = r.float() * 0.02 + 0.008;
      const f2 = r.float() * 0.03 + 0.01;
      const ph = r.float() * 6;
      for (let i = 0; i < 28; i++) {
        let d = "";
        for (let x = 0; x <= S; x += 10) {
          const y = 60 + i * 18 + Math.sin(x * f1 + ph + i * 0.18) * 26 + Math.sin(x * f2 + i * 0.4) * 12;
          d += `${x === 0 ? "M" : "L"}${x} ${y.toFixed(1)} `;
        }
        body.push(`<path d="${d}" fill="none" stroke="${i % 7 === 3 ? a1 : fg}" stroke-width="${i % 7 === 3 ? 3 : 1.2}"/>`);
      }
      body.push(`<rect x="0" y="0" width="${S}" height="48" fill="${bg}"/>`);
      body.push(`<text x="20" y="32" font-family="${MONO}" font-size="18" fill="${fg}">${artist.toUpperCase()} — ${title.toUpperCase()}</text>`);
      break;
    }
    case "blocks": {
      body.push(`<rect width="${S}" height="${S}" fill="${bg}"/>`);
      let y = 0;
      while (y < S) {
        const h = r.int(8, 60);
        const x = r.int(-100, 300);
        body.push(`<rect x="${x}" y="${y}" width="${r.int(200, 700)}" height="${h}" fill="${r.pick([fg, a1, a2, bg])}"/>`);
        y += h + r.int(0, 10);
      }
      body.push(`<rect x="30" y="470" width="400" height="100" fill="${bg}"/>`);
      body.push(`<text x="44" y="512" font-family="${SANS}" font-weight="700" font-size="30" fill="${fg}">${title}</text>`);
      body.push(`<text x="44" y="550" font-family="${MONO}" font-size="18" fill="${fg}">${artist}</text>`);
      break;
    }
    case "grid": {
      body.push(`<rect width="${S}" height="${S}" fill="${bg}"/>`);
      const n = r.pick([4, 5, 6, 8]);
      const cell = S / n;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          if (r.chance(0.42)) {
            const c = r.pick([fg, a1, a2]);
            const k = r.int(0, 3);
            const x = i * cell;
            const y = j * cell;
            if (k === 0) body.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${c}"/>`);
            else if (k === 1) body.push(`<path d="M${x} ${y} A${cell} ${cell} 0 0 1 ${x + cell} ${y + cell} L${x} ${y + cell} Z" fill="${c}"/>`);
            else if (k === 2) body.push(`<circle cx="${x + cell / 2}" cy="${y + cell / 2}" r="${cell / 2.4}" fill="${c}"/>`);
            else body.push(`<path d="M${x} ${y + cell} L${x + cell} ${y} L${x + cell} ${y + cell} Z" fill="${c}"/>`);
          }
        }
      body.push(`<text x="22" y="${S - 20}" font-family="${MONO}" font-size="16" fill="${fg}" stroke="${bg}" stroke-width="5" paint-order="stroke">${artist} · ${title} · ${cat}</text>`);
      break;
    }
    case "duotone-arc": {
      body.push(`<rect width="${S}" height="${S}" fill="${a2}"/>`);
      body.push(`<path d="M0 ${S} A${S} ${S} 0 0 1 ${S} 0 L${S} ${S} Z" fill="${bg}"/>`);
      body.push(`<circle cx="${r.int(150, 450)}" cy="${r.int(150, 300)}" r="${r.int(50, 110)}" fill="${a1}"/>`);
      body.push(`<text x="${S - 30}" y="${S - 70}" text-anchor="end" font-family="${SANS}" font-weight="700" font-size="40" fill="${fg}">${artist}</text>`);
      body.push(`<text x="${S - 30}" y="${S - 32}" text-anchor="end" font-family="${SANS}" font-size="24" fill="${fg}">${title}</text>`);
      break;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}" role="img" aria-label="${artist} – ${title} (original demonstration sleeve)"><defs>${defs.join("")}</defs>${body.join("")}</svg>`;
}

/** Reverse sleeve: original information panel (no invented credits beyond fictional tracklist). */
export function renderBackSleeve(spec: SleeveSpec, tracks: Array<{ position: string; title: string; version: string | null }>): string {
  const [bg, fg, a1] = paletteFor(spec.seed + spec.style.length);
  const lines = tracks
    .map(
      (t, i) =>
        `<text x="60" y="${170 + i * 34}" font-family="${MONO}" font-size="20" fill="${fg}">${esc(t.position)}  ${esc(t.title)}${t.version ? ` (${esc(t.version)})` : ""}</text>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><rect width="600" height="600" fill="${bg}"/><rect x="40" y="40" width="520" height="520" fill="none" stroke="${fg}" stroke-width="1.5"/><text x="60" y="100" font-family="${SANS}" font-weight="700" font-size="28" fill="${fg}">${esc(spec.artist)}</text><text x="60" y="132" font-family="${SANS}" font-size="20" fill="${a1}">${esc(spec.title)}</text>${lines}<text x="60" y="520" font-family="${MONO}" font-size="14" fill="${fg}">${esc(spec.label)} · ${esc(spec.cat)}</text><text x="60" y="542" font-family="${MONO}" font-size="11" fill="${fg}" opacity="0.6">Fictional demonstration release · original artwork generated for CR4TES</text></svg>`;
}

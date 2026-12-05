/**
 * Static and rotating equipment artwork for the CR4TES DD-1 deck (original
 * design and branding — inspired by professional direct-drive decks, no
 * third-party marks).
 */
import { memo } from "react";
import { ARM_LENGTH, CENTER, DECK_H, DECK_W, PIVOT, PLATTER_R, SLIPMAT_R, STROBE_INNER_R } from "@/lib/turntable/geometry";

/* ------------------------------------------------------------------ */
/* Chassis (stationary)                                                */
/* ------------------------------------------------------------------ */

export const Chassis = memo(function Chassis({ quality }: { quality: "high" | "low" }) {
  const cx = CENTER.x;
  const cy = CENTER.y;
  return (
    <svg viewBox={`0 0 ${DECK_W} ${DECK_H}`} width="100%" height="100%" aria-hidden="true" focusable="false" className="absolute inset-0">
      <defs>
        <linearGradient id="ch-body" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#34383b" />
          <stop offset="0.45" stopColor="#25282a" />
          <stop offset="1" stopColor="#1b1d1f" />
        </linearGradient>
        <linearGradient id="ch-edge" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5a5f63" />
          <stop offset="0.5" stopColor="#2a2d30" />
          <stop offset="1" stopColor="#0c0d0e" />
        </linearGradient>
        <radialGradient id="ch-well" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.9" stopColor="#09090a" />
          <stop offset="0.97" stopColor="#141517" />
          <stop offset="1" stopColor="#2a2d30" />
        </radialGradient>
        <radialGradient id="ch-base" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#6d7275" />
          <stop offset="0.55" stopColor="#3a3e41" />
          <stop offset="1" stopColor="#1d1f21" />
        </radialGradient>
        <radialGradient id="ch-lamp" cx="0.45" cy="0.4" r="0.6">
          <stop offset="0" stopColor="#c7ccd0" />
          <stop offset="0.6" stopColor="#7e8488" />
          <stop offset="1" stopColor="#2c2f31" />
        </radialGradient>
        {quality === "high" && (
          <filter id="ch-brush" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.0015 0.85" numOctaves="2" seed="7" />
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncA type="linear" slope="0.09" />
            </feComponentTransfer>
          </filter>
        )}
        <filter id="ch-soft" x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>

      {/* Body with bevelled edge */}
      <rect x="6" y="6" width={DECK_W - 12} height={DECK_H - 12} rx="26" fill="url(#ch-edge)" />
      <rect x="11" y="11" width={DECK_W - 22} height={DECK_H - 22} rx="22" fill="url(#ch-body)" />
      {quality === "high" && <rect x="11" y="11" width={DECK_W - 22} height={DECK_H - 22} rx="22" filter="url(#ch-brush)" />}
      <rect x="12" y="12" width={DECK_W - 24} height={DECK_H - 24} rx="21" fill="none" stroke="#ffffff" strokeOpacity="0.07" strokeWidth="1.5" />

      {/* Platter well (recess) */}
      <circle cx={cx} cy={cy} r={PLATTER_R + 9} fill="url(#ch-well)" />
      <circle cx={cx} cy={cy} r={PLATTER_R + 9} fill="none" stroke="#000" strokeOpacity="0.6" strokeWidth="2" />

      {/* Original wordmark and model markings */}
      <text x="40" y="62" fontFamily="IBM Plex Sans, sans-serif" fontWeight="700" fontSize="22" letterSpacing="5" fill="#c9cdd0" fillOpacity="0.85">CR4TES</text>
      <text x="40" y="82" fontFamily="IBM Plex Mono, monospace" fontSize="10.5" letterSpacing="2.5" fill="#93989a">DD-1 · QUARTZ DIRECT DRIVE</text>

      {/* Strobe illuminator housing (front-left of platter) */}
      <circle cx="58" cy="612" r="23" fill="#121314" />
      <circle cx="58" cy="612" r="19" fill="url(#ch-lamp)" />
      <circle cx="58" cy="612" r="9" fill="#2b1c14" />

      {/* Speed markings (closer to the platter than to the start/stop button) */}
      <text x="244" y="716" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="13" fill="#c9cdd0">33⅓</text>
      <text x="316" y="716" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="13" fill="#c9cdd0">45</text>
      <text x="104" y="680" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="9.5" letterSpacing="1.8" fill="#93989a">START · STOP</text>

      {/* Tonearm base plinth */}
      <circle cx={PIVOT.x} cy={PIVOT.y} r="88" fill="#151617" />
      <circle cx={PIVOT.x} cy={PIVOT.y} r="84" fill="none" stroke="#3a3e41" strokeWidth="1.5" />
      <circle cx={PIVOT.x} cy={PIVOT.y} r="62" fill="url(#ch-base)" />
      <circle cx={PIVOT.x} cy={PIVOT.y} r="62" fill="none" stroke="#0b0b0c" strokeWidth="2" />
      <g stroke="#1b1c1d" strokeWidth="1">
        {Array.from({ length: 48 }, (_, i) => {
          const a = (i / 48) * Math.PI * 2;
          return <line key={i} x1={PIVOT.x + 56 * Math.cos(a)} y1={PIVOT.y + 56 * Math.sin(a)} x2={PIVOT.x + 61 * Math.cos(a)} y2={PIVOT.y + 61 * Math.sin(a)} />;
        })}
      </g>
      <circle cx={PIVOT.x} cy={PIVOT.y} r="40" fill="#202224" stroke="#4b5054" strokeWidth="1.2" />
      <text x={PIVOT.x + 70} y={PIVOT.y + 98} fontFamily="IBM Plex Mono, monospace" fontSize="8.5" fill="#93989a" letterSpacing="1.2" textAnchor="middle">HEIGHT</text>

      {/* Arm rest post */}
      <rect x={PIVOT.x - 13} y="552" width="26" height="38" rx="6" fill="#141516" stroke="#3a3e41" />
      {/* Cue lever slot */}
      <rect x="868" y="585" width="22" height="64" rx="10" fill="#0e0f10" stroke="#3a3e41" />
      <text x="879" y="664" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="8.5" fill="#93989a" letterSpacing="1.2">CUE</text>

      {/* Pitch fader slot and scale */}
      <rect x="918" y="448" width="24" height="296" rx="5" fill="#0b0c0d" stroke="#000" strokeOpacity="0.6" />
      <rect x="927" y="456" width="6" height="280" rx="3" fill="#000" />
      <g fontFamily="IBM Plex Mono, monospace" fontSize="10" fill="#b8bcbf" textAnchor="end">
        {[-8, -6, -4, -2, 0, 2, 4, 6, 8].map((v) => {
          const y = 596 + (v / 8) * 136;
          return (
            <g key={v}>
              <line x1="902" x2={v === 0 ? 914 : 910} y1={y} y2={y} stroke="#b8bcbf" strokeWidth={v === 0 ? 2 : 1} />
              <text x="898" y={y + 3.5} fill={v === 0 ? "#7e9e83" : "#b8bcbf"}>{v > 0 ? `+${v}` : v === 0 ? "0" : v}</text>
            </g>
          );
        })}
      </g>
      <text x="930" y="760" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="9" letterSpacing="1.5" fill="#93989a">PITCH %</text>

      {/* Corner screws */}
      {[[30, 30], [970, 30], [30, 760], [970, 760]].map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="5" fill="#1a1b1c" stroke="#45494c" strokeWidth="0.8" />
          <line x1={x! - 3} y1={y} x2={x! + 3} y2={y} stroke="#0c0c0c" strokeWidth="1.2" />
        </g>
      ))}

      {/* Contact shadow where the platter sits */}
      <ellipse cx={cx + 8} cy={cy + 14} rx={PLATTER_R} ry={PLATTER_R} fill="#000" opacity="0.45" filter="url(#ch-soft)" />
    </svg>
  );
});

/* ------------------------------------------------------------------ */
/* Platter with strobe markings (rotating)                             */
/* ------------------------------------------------------------------ */

const STROBE_ROWS = [
  { r: 355, n: 180, w: 2.6 },
  { r: 348, n: 174, w: 2.6 },
  { r: 341, n: 168, w: 2.6 },
  { r: 334, n: 162, w: 2.6 },
];

export const PlatterArt = memo(function PlatterArt({ quality }: { quality: "high" | "low" }) {
  const R = PLATTER_R;
  return (
    <svg viewBox={`${-R} ${-R} ${2 * R} ${2 * R}`} width="100%" height="100%" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="pl-rim">
          <stop offset="0.9" stopColor="#6b7073" />
          <stop offset="0.955" stopColor="#a9afb2" />
          <stop offset="0.985" stopColor="#5c6164" />
          <stop offset="1" stopColor="#2b2e30" />
        </radialGradient>
      </defs>
      <circle r={R} fill="url(#pl-rim)" />
      <circle r={STROBE_INNER_R} fill="#1b1c1e" />
      {/* Strobe dots: four rows with different counts (as on calibrated platters) */}
      {STROBE_ROWS.slice(0, quality === "high" ? 4 : 2).map((row) => (
        <g key={row.r} fill="#2a2c2e">
          {Array.from({ length: row.n }, (_, i) => {
            const a = (i / row.n) * 360;
            return <rect key={i} x={row.r - 2.6} y={-row.w / 2} width={4.6} height={row.w} transform={`rotate(${a})`} />;
          })}
        </g>
      ))}
      {/* Engraved calibration tab: asymmetric reference mark */}
      <g transform="rotate(-38)">
        <rect x={331} y={-9} width={26} height={18} rx={2} fill="#c3c8cb" />
        <text x={344} y={3.5} textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize={8} fill="#222" transform="rotate(90 344 0)">50</text>
      </g>
      <g transform="rotate(142)">
        <rect x={333} y={-5} width={20} height={10} rx={2} fill="#8d9295" />
      </g>
    </svg>
  );
});

/* ------------------------------------------------------------------ */
/* Slipmat (rotating with the platter)                                 */
/* ------------------------------------------------------------------ */

export const SlipmatArt = memo(function SlipmatArt({ quality }: { quality: "high" | "low" }) {
  const R = SLIPMAT_R;
  return (
    <svg viewBox={`${-R} ${-R} ${2 * R} ${2 * R}`} width="100%" height="100%" aria-hidden="true" focusable="false">
      <defs>
        {quality === "high" && (
          <filter id="sm-felt" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="3" />
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncA type="linear" slope="0.22" />
            </feComponentTransfer>
          </filter>
        )}
        <path id="sm-arc" d={`M ${-250} 0 A 250 250 0 0 1 250 0`} />
      </defs>
      <circle r={R} fill="#151617" />
      {quality === "high" && <circle r={R} filter="url(#sm-felt)" />}
      <circle r={R - 1} fill="none" stroke="#000" strokeOpacity="0.5" strokeWidth="2" />
      <text fontFamily="IBM Plex Sans, sans-serif" fontWeight={700} fontSize={44} letterSpacing={18} fill="#2c2e31">
        <textPath href="#sm-arc" startOffset="12%">CR4TES</textPath>
      </text>
      <text y={250} textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize={13} letterSpacing={6} fill="#2a2c2e">DIG · LISTEN · KEEP</text>
      <circle r={8} fill="#0c0c0c" />
    </svg>
  );
});

/* ------------------------------------------------------------------ */
/* Tonearm (drawn pointing along +x from the pivot; rotated by the deck)  */
/* ------------------------------------------------------------------ */

export const ToneArmArt = memo(function ToneArmArt({ shadow = false }: { shadow?: boolean }) {
  const L = ARM_LENGTH;
  const tube = shadow ? "#000" : "url(#arm-tube)";
  return (
    <svg viewBox={`0 0 ${DECK_W} ${DECK_H}`} width="100%" height="100%" aria-hidden="true" focusable="false" className="absolute inset-0 overflow-visible">
      <defs>
        <linearGradient id="arm-tube" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2f4f5" />
          <stop offset="0.45" stopColor="#b5babd" />
          <stop offset="0.55" stopColor="#8a9094" />
          <stop offset="1" stopColor="#d9dddf" />
        </linearGradient>
        <linearGradient id="arm-weight" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#1a1b1c" />
          <stop offset="0.5" stopColor="#4a4e51" />
          <stop offset="1" stopColor="#1a1b1c" />
        </linearGradient>
        <linearGradient id="arm-shell" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2c2e30" />
          <stop offset="1" stopColor="#111213" />
        </linearGradient>
      </defs>
      <g transform={`translate(${PIVOT.x} ${PIVOT.y})`} opacity={shadow ? 0.55 : 1}>
        {/* Counterweight (behind the pivot) */}
        <rect x={-128} y={-17} width={50} height={34} rx={5} fill={shadow ? "#000" : "url(#arm-weight)"} />
        {!shadow && (
          <g stroke="#0b0b0c" strokeWidth={1}>
            {[-120, -112, -104, -96, -88].map((x) => (
              <line key={x} x1={x} x2={x} y1={-16} y2={16} />
            ))}
          </g>
        )}
        <rect x={-78} y={-5} width={60} height={10} rx={3} fill={shadow ? "#000" : "#7d8387"} />
        {/* Gimbal */}
        <circle r={22} fill={shadow ? "#000" : "#2b2e30"} stroke={shadow ? "none" : "#5d6266"} strokeWidth={1.5} />
        <circle r={10} fill={shadow ? "#000" : "#9aa0a3"} />
        {/* S-shaped arm tube ending at the headshell collar */}
        <path
          d={`M 18 0 C 120 0, 170 -26, 255 -26 C 335 -26, 370 8, ${L - 70} 10`}
          fill="none"
          stroke={tube}
          strokeWidth={9}
          strokeLinecap="round"
        />
        {!shadow && <path d={`M 18 -2 C 120 -2, 170 -28, 255 -28 C 335 -28, 370 6, ${L - 70} 8`} fill="none" stroke="#fff" strokeOpacity={0.55} strokeWidth={1.4} />}
        {/* Headshell collar */}
        <rect x={L - 78} y={3} width={16} height={14} rx={2} fill={shadow ? "#000" : "#2f3234"} />
        {/* Headshell, offset ~22° with stylus tip exactly at (L, 0) */}
        <g transform={`translate(${L} 0) rotate(-22)`}>
          <path d="M -68 6 L -10 -15 L 12 -15 L 16 -5 L 16 8 L -6 14 L -68 14 Z" fill={shadow ? "#000" : "url(#arm-shell)"} stroke={shadow ? "none" : "#55595d"} strokeWidth={1} transform="rotate(22 0 0) translate(0 -2)" />
          {/* Cartridge */}
          <rect x={-14} y={-10} width={24} height={20} rx={2} fill={shadow ? "#000" : "#141414"} stroke={shadow ? "none" : "#cd764b"} strokeWidth={1.2} transform="rotate(22 0 0)" />
          {/* Finger lift */}
          <path d="M 0 -15 L 6 -34 L 13 -36" fill="none" stroke={shadow ? "#000" : "#c6cbce"} strokeWidth={3} strokeLinecap="round" transform="rotate(22 0 0)" />
        </g>
        {/* Stylus tip marker */}
        {!shadow && <circle cx={L} cy={0} r={1.6} fill="#cd764b" />}
      </g>
    </svg>
  );
});

/** Arm-rest clip drawn above the arm so a parked arm sits inside it. */
export function ArmRestClip() {
  return (
    <svg viewBox={`0 0 ${DECK_W} ${DECK_H}`} width="100%" height="100%" aria-hidden="true" className="pointer-events-none absolute inset-0">
      <path d={`M ${PIVOT.x - 12} 566 q 12 -10 24 0`} fill="none" stroke="#5a5f63" strokeWidth={4} strokeLinecap="round" />
    </svg>
  );
}

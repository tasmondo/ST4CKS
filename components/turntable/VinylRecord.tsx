/**
 * Rotating vinyl artwork (grooves, asymmetric surface details, dead-wax
 * etching and an original centre label). Drawn once per release as SVG and
 * rotated by the compositor — never re-rendered per frame.
 */
import { memo, useMemo } from "react";
import type { ReleaseView, TrackView } from "@/types/view";
import { INNER_R, LABEL_R, LEAD_IN_R, RECORD_R } from "@/lib/turntable/geometry";
import { stableHash } from "@/features/metadata/normalise";

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const arc = (r: number, a0: number, a1: number) => {
  const p0 = [r * Math.cos(a0), r * Math.sin(a0)];
  const p1 = [r * Math.cos(a1), r * Math.sin(a1)];
  return `M ${p0[0]!.toFixed(2)} ${p0[1]!.toFixed(2)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p1[0]!.toFixed(2)} ${p1[1]!.toFixed(2)}`;
};

interface Props {
  release: ReleaseView;
  track: TrackView | null;
  quality: "high" | "low";
}

function VinylRecordImpl({ release, track, quality }: Props) {
  const seed = parseInt(stableHash(release.id).slice(0, 8), 16);
  const side = track?.side ?? release.tracks[0]?.side ?? "A";
  const sideTracks = release.tracks.filter((t) => (t.side ?? "A") === side);

  const { grooves, gaps, specks, scratches, sheenArcs } = useMemo(() => {
    const r = rng(seed);
    // Track gaps (bands) proportional to durations on this side.
    const durations = sideTracks.map((t) => t.durationMs ?? 300000);
    const total = durations.reduce((a, b) => a + b, 0) || 1;
    const gapRadii: number[] = [];
    let acc = 0;
    for (let i = 0; i < durations.length - 1; i++) {
      acc += durations[i]!;
      gapRadii.push(LEAD_IN_R - (acc / total) * (LEAD_IN_R - INNER_R));
    }
    const step = quality === "high" ? 1.35 : 3;
    const grooves: Array<{ r: number; o: number; w: number }> = [];
    for (let rr = INNER_R; rr <= LEAD_IN_R; rr += step + r() * 0.5) {
      if (gapRadii.some((g) => Math.abs(rr - g) < 2.2)) continue;
      grooves.push({ r: rr, o: 0.25 + r() * 0.55, w: 0.45 + r() * 0.5 });
    }
    const specks = Array.from({ length: quality === "high" ? 22 : 8 }, () => {
      const a = r() * Math.PI * 2;
      const rad = INNER_R + r() * (RECORD_R - INNER_R);
      return { x: rad * Math.cos(a), y: rad * Math.sin(a), s: 0.5 + r() * 1.1, o: 0.25 + r() * 0.45 };
    });
    const scratches = Array.from({ length: 3 }, () => {
      const a0 = r() * Math.PI * 2;
      return { d: arc(INNER_R + 20 + r() * 160, a0, a0 + 0.2 + r() * 0.6), o: 0.12 + r() * 0.12 };
    });
    // Pressing variation: faint brighter groove segments (visibly asymmetric under rotation).
    const sheenArcs = Array.from({ length: 7 }, () => {
      const a0 = r() * Math.PI * 2;
      return { d: arc(INNER_R + 10 + r() * 175, a0, a0 + 0.6 + r() * 1.4), w: 3 + r() * 9, o: 0.035 + r() * 0.05 };
    });
    return { grooves, gaps: gapRadii, specks, scratches, sheenArcs };
  }, [seed, quality, sideTracks]);

  const style = release.label?.style ?? { paper: "#e9e3d3", ink: "#151515", motif: "rings" };
  const labelName = (release.label?.name ?? "Independent").toUpperCase();
  const cat = release.catalogueNumber ?? "";
  const R = RECORD_R;
  const id = `v${seed.toString(36)}`;

  return (
    <svg viewBox={`${-R} ${-R} ${2 * R} ${2 * R}`} width="100%" height="100%" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}-base`}>
          <stop offset="0" stopColor="#141414" />
          <stop offset="0.6" stopColor="#0d0d0e" />
          <stop offset="0.97" stopColor="#151517" />
          <stop offset="1" stopColor="#050505" />
        </radialGradient>
        <path id={`${id}-top`} d={arc(LABEL_R - 22, Math.PI * 1.08, Math.PI * 1.92)} />
        <path id={`${id}-wax`} d={arc(LABEL_R + 11, Math.PI * 0.15, Math.PI * 0.85)} />
        <path id={`${id}-wax2`} d={arc(LABEL_R + 11, Math.PI * 1.2, Math.PI * 1.55)} />
      </defs>
      {/* Vinyl body */}
      <circle r={R} fill={`url(#${id}-base)`} />
      {/* Edge bead and lead-in */}
      <circle r={R - 2.5} fill="none" stroke="#202022" strokeWidth={3} />
      <circle r={LEAD_IN_R + 4} fill="none" stroke="#1c1c1e" strokeWidth={6} />
      {/* Grooves */}
      <g fill="none" stroke="#000">
        {grooves.map((g, i) => (
          <circle key={i} r={g.r} strokeOpacity={g.o} strokeWidth={g.w} />
        ))}
      </g>
      <g fill="none" stroke="#3a3a3e">
        {grooves.filter((_, i) => i % 9 === 0).map((g, i) => (
          <circle key={i} r={g.r + 0.6} strokeOpacity={0.35} strokeWidth={0.35} />
        ))}
      </g>
      {/* Track gaps: smooth, slightly glossier bands */}
      {gaps.map((g, i) => (
        <circle key={i} r={g} fill="none" stroke="#2b2b2f" strokeWidth={3.4} strokeOpacity={0.9} />
      ))}
      {/* Pressing variation & imperfections (asymmetric — makes rotation visible) */}
      {sheenArcs.map((s, i) => (
        <path key={i} d={s.d} fill="none" stroke="#9aa0a8" strokeOpacity={s.o} strokeWidth={s.w} strokeLinecap="round" />
      ))}
      {scratches.map((s, i) => (
        <path key={i} d={s.d} fill="none" stroke="#c9cdd2" strokeOpacity={s.o} strokeWidth={0.6} />
      ))}
      {specks.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.s} fill="#d6d6d6" fillOpacity={s.o} />
      ))}
      {/* Run-out / dead wax with etched matrix */}
      <circle r={INNER_R - 1} fill="#121214" />
      <circle r={INNER_R - 4} fill="none" stroke="#000" strokeOpacity={0.6} strokeWidth={0.8} />
      <text fontFamily="IBM Plex Mono, monospace" fontSize={7.5} fill="#7d7f84" fillOpacity={0.75} letterSpacing={1}>
        <textPath href={`#${id}-wax`}>{`${cat || "NO-CAT"}-${side}1 ✻ ${release.origin === "demo" ? "DEMO CUT" : "CUT"}`}</textPath>
      </text>
      <text fontFamily="IBM Plex Mono, monospace" fontSize={6.5} fill="#7d7f84" fillOpacity={0.55} letterSpacing={1.4}>
        <textPath href={`#${id}-wax2`}>{`△ ${seed.toString(36).slice(0, 5).toUpperCase()}`}</textPath>
      </text>
      {/* Centre label (original generic label, never provider artwork) */}
      <circle r={LABEL_R} fill={style.paper} />
      <LabelMotif motif={style.motif} ink={style.ink} paper={style.paper} />
      <circle r={LABEL_R - 1.2} fill="none" stroke="#000" strokeOpacity={0.25} strokeWidth={1.2} />
      <text fontFamily="IBM Plex Sans, sans-serif" fontWeight={700} fontSize={13} fill={style.ink} letterSpacing={2.2} textAnchor="middle">
        <textPath href={`#${id}-top`} startOffset="50%">{labelName.slice(0, 26)}</textPath>
      </text>
      <text y={-30} textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize={10} fill={style.ink} fillOpacity={0.85}>{cat}</text>
      <g fontFamily="IBM Plex Sans, sans-serif" fill={style.ink} textAnchor="middle">
        <text y={26} fontSize={11.5} fontWeight={600}>{release.artists.join(" & ").slice(0, 28)}</text>
        <text y={41} fontSize={10}>{release.title.slice(0, 30)}</text>
        <text y={62} fontSize={9} fontFamily="IBM Plex Mono, monospace" fillOpacity={0.8}>{`SIDE ${side}`}</text>
        {sideTracks.slice(0, 3).map((t, i) => (
          <text key={t.id} x={-62} y={-8 + i * 11} fontSize={7.5} textAnchor="start" fontFamily="IBM Plex Mono, monospace" fillOpacity={0.75}>
            {`${t.position} ${t.title}${t.version ? ` (${t.version})` : ""}`.slice(0, 22)}
          </text>
        ))}
      </g>
      <text x={60} y={-12} fontSize={9} fontFamily="IBM Plex Mono, monospace" fill={style.ink} fillOpacity={0.85}>33⅓</text>
      <text x={60} y={-2} fontSize={6.5} fontFamily="IBM Plex Mono, monospace" fill={style.ink} fillOpacity={0.7}>RPM</text>
      <text y={88} textAnchor="middle" fontSize={6} fontFamily="IBM Plex Mono, monospace" fill={style.ink} fillOpacity={0.6}>
        {release.origin === "demo" ? "FICTIONAL DEMONSTRATION RELEASE" : "℗ SEE SOURCE ATTRIBUTION"}
      </text>
      {/* Spindle hole */}
      <circle r={5.2} fill="#070707" />
    </svg>
  );
}

function LabelMotif({ motif, ink, paper }: { motif: string; ink: string; paper: string }) {
  switch (motif) {
    case "split":
      return <path d={`M ${-LABEL_R} 0 A ${LABEL_R} ${LABEL_R} 0 0 0 ${LABEL_R} 0 Z`} fill={ink} fillOpacity={0.12} />;
    case "sunburst":
      return (
        <g stroke={ink} strokeOpacity={0.1} strokeWidth={2}>
          {Array.from({ length: 24 }, (_, i) => {
            const a = (i / 24) * Math.PI * 2;
            return <line key={i} x1={14 * Math.cos(a)} y1={14 * Math.sin(a)} x2={LABEL_R * Math.cos(a)} y2={LABEL_R * Math.sin(a)} />;
          })}
        </g>
      );
    case "stripe":
      return <rect x={-LABEL_R} y={-8} width={LABEL_R * 2} height={16} fill={ink} fillOpacity={0.14} />;
    case "dot":
      return <circle cx={52} cy={-52} r={16} fill={ink} fillOpacity={0.85} />;
    case "type":
      return <circle r={LABEL_R - 10} fill="none" stroke={ink} strokeOpacity={0.35} strokeWidth={0.8} strokeDasharray="2 3" />;
    default:
      return (
        <g fill="none" stroke={ink} strokeOpacity={0.18}>
          <circle r={LABEL_R - 8} strokeWidth={1.4} />
          <circle r={LABEL_R - 14} strokeWidth={0.6} />
          <circle r={18} fill={paper} strokeWidth={0.8} />
        </g>
      );
  }
}

export const VinylRecord = memo(VinylRecordImpl);

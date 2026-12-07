/**
 * Original demonstration audio synthesiser.
 *
 * Renders the short, original electronic tracks the demo catalogue links
 * (genre studies plus the ten crate pieces; no samples, no existing
 * recordings) from code — drum synthesis, filtered oscillators, simple
 * effects — then encodes them to MP3 with ffmpeg. Durations exactly match
 * the catalogue durations of the playable demo recordings.
 *
 *   npm run demo:audio
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Rng } from "./demo/prng";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "public/demo-audio");
const TMP = path.join(ROOT, ".audio-tmp");
const SR = 44100;

type Wave = "saw" | "square" | "sine" | "tri";

class Mix {
  L: Float32Array;
  R: Float32Array;
  constructor(public n: number) {
    this.L = new Float32Array(n);
    this.R = new Float32Array(n);
  }
  add(i: number, v: number, pan: number) {
    if (i < 0 || i >= this.n) return;
    const l = Math.cos(((pan + 1) * Math.PI) / 4);
    const r = Math.sin(((pan + 1) * Math.PI) / 4);
    this.L[i]! += v * l;
    this.R[i]! += v * r;
  }
}

function osc(w: Wave, ph: number): number {
  const p = ph - Math.floor(ph);
  switch (w) {
    case "saw":
      return 2 * p - 1;
    case "square":
      return p < 0.5 ? 1 : -1;
    case "tri":
      return 4 * Math.abs(p - 0.5) - 1;
    default:
      return Math.sin(2 * Math.PI * p);
  }
}

/** Chamberlin state-variable filter. */
class SVF {
  low = 0;
  band = 0;
  process(x: number, cutoff: number, q: number, mode: "lp" | "hp" | "bp"): number {
    const f = Math.min(1.2, 2 * Math.sin((Math.PI * Math.min(cutoff, SR / 6)) / SR));
    const damp = 1 / Math.max(0.5, q);
    this.low += f * this.band;
    const high = x - this.low - damp * this.band;
    this.band += f * high;
    return mode === "lp" ? this.low : mode === "hp" ? high : this.band;
  }
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);

interface Ctx {
  mix: Mix;
  send: Mix; // delay send
  verb: Mix; // reverb send
  rng: Rng;
}

function kick(c: Ctx, t: number, g: number, o: { f0?: number; f1?: number; decay?: number; drive?: number } = {}) {
  const f0 = o.f0 ?? 150, f1 = o.f1 ?? 46, decay = o.decay ?? 0.42, drive = o.drive ?? 1.6;
  const start = Math.floor(t * SR);
  const len = Math.floor(decay * 1.6 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const tt = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-tt * 28);
    ph += f / SR;
    const env = Math.exp(-tt / (decay / 3.2));
    const click = i < 90 ? (1 - i / 90) * 0.5 : 0;
    const v = Math.tanh(Math.sin(2 * Math.PI * ph) * env * drive) * g + click * g * 0.3;
    c.mix.add(start + i, v, 0);
  }
}

function noiseHit(c: Ctx, t: number, g: number, o: { decay: number; cutoff: number; mode: "hp" | "bp" | "lp"; q?: number; pan?: number; tone?: number; send?: number; verb?: number }) {
  const start = Math.floor(t * SR);
  const len = Math.floor(o.decay * 5 * SR);
  const f = new SVF();
  for (let i = 0; i < len; i++) {
    const tt = i / SR;
    const env = Math.exp(-tt / o.decay);
    let x = (c.rng.float() * 2 - 1) * env;
    if (o.tone) x += Math.sin(2 * Math.PI * o.tone * tt) * Math.exp(-tt / 0.05) * 0.6;
    const v = f.process(x, o.cutoff, o.q ?? 0.8, o.mode) * g;
    c.mix.add(start + i, v, o.pan ?? 0);
    if (o.send) c.send.add(start + i, v * o.send, o.pan ?? 0);
    if (o.verb) c.verb.add(start + i, v * o.verb, o.pan ?? 0);
  }
}

function clap(c: Ctx, t: number, g: number, pan = 0, verb = 0.25) {
  for (const [dt, gg] of [[0, 0.6], [0.011, 0.55], [0.022, 1]] as const) noiseHit(c, t + dt, g * gg, { decay: dt < 0.02 ? 0.006 : 0.07, cutoff: 1400, mode: "bp", q: 1.2, pan, verb });
}

interface ToneOpts {
  wave: Wave;
  dur: number;
  g: number;
  pan?: number;
  cutoff?: number;
  envAmt?: number;
  envDecay?: number;
  q?: number;
  attack?: number;
  release?: number;
  detune?: number;
  voices?: number;
  send?: number;
  verb?: number;
  lfoRate?: number;
  lfoDepth?: number;
  glideFrom?: number;
}

function tone(c: Ctx, t: number, freq: number, o: ToneOpts) {
  const start = Math.floor(t * SR);
  const attack = o.attack ?? 0.003, release = o.release ?? 0.05;
  const total = Math.floor((o.dur + release) * SR);
  const voices = o.voices ?? 1;
  const phases = Array.from({ length: voices }, () => c.rng.float());
  const fl = new SVF(), fr = new SVF();
  for (let i = 0; i < total; i++) {
    const tt = i / SR;
    const amp = tt < attack ? tt / attack : tt < o.dur ? 1 : Math.max(0, 1 - (tt - o.dur) / release);
    let f = freq;
    if (o.glideFrom) f = freq + (o.glideFrom - freq) * Math.exp(-tt * 40);
    let l = 0, r = 0;
    for (let v = 0; v < voices; v++) {
      const det = voices > 1 ? (v / (voices - 1) - 0.5) * (o.detune ?? 0.012) : 0;
      phases[v]! += (f * (1 + det)) / SR;
      const s = osc(o.wave, phases[v]!);
      if (v % 2 === 0) l += s;
      else r += s;
      if (voices === 1) r = l;
    }
    const norm = voices > 1 ? 2 / voices : 1;
    l *= norm;
    r *= norm;
    const lfo = o.lfoRate ? (Math.sin(2 * Math.PI * o.lfoRate * (t + tt)) * 0.5 + 0.5) * (o.lfoDepth ?? 0) : 0;
    const cut = (o.cutoff ?? 8000) * (1 + (o.envAmt ?? 0) * Math.exp(-tt / (o.envDecay ?? 0.2))) * (1 + lfo);
    const vl = fl.process(l, cut, o.q ?? 0.9, "lp") * amp * o.g;
    const vr = fr.process(r, cut, o.q ?? 0.9, "lp") * amp * o.g;
    const pan = o.pan ?? 0;
    const pl = Math.cos(((pan + 1) * Math.PI) / 4), pr = Math.sin(((pan + 1) * Math.PI) / 4);
    const idx = start + i;
    if (idx >= c.mix.n) break;
    c.mix.L[idx]! += vl * pl * 1.41;
    c.mix.R[idx]! += vr * pr * 1.41;
    if (o.send) {
      c.send.L[idx]! += vl * o.send;
      c.send.R[idx]! += vr * o.send;
    }
    if (o.verb) {
      c.verb.L[idx]! += vl * o.verb;
      c.verb.R[idx]! += vr * o.verb;
    }
  }
}

function applyDelay(mix: Mix, send: Mix, time: number, fb: number, tone = 2500) {
  const d = Math.floor(time * SR);
  const bl = new Float32Array(mix.n), br = new Float32Array(mix.n);
  const fl = new SVF(), fr = new SVF();
  for (let i = 0; i < mix.n; i++) {
    const dl = i >= d ? br[i - d]! : 0; // ping-pong
    const dr = i >= d ? bl[i - d]! : 0;
    bl[i] = send.L[i]! + fl.process(dl, tone, 0.7, "lp") * fb;
    br[i] = send.R[i]! + fr.process(dr, tone, 0.7, "lp") * fb;
    mix.L[i]! += bl[i]! * 0.55;
    mix.R[i]! += br[i]! * 0.55;
  }
}

function applyReverb(mix: Mix, send: Mix, size = 1) {
  const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((n) => Math.floor(n * size));
  const aps = [225, 556, 441];
  for (const [ch, out, spread] of [[send.L, mix.L, 0], [send.R, mix.R, 23]] as const) {
    const acc = new Float32Array(mix.n);
    for (const len0 of combs) {
      const len = len0 + spread;
      const buf = new Float32Array(len);
      let idx = 0, lp = 0;
      for (let i = 0; i < mix.n; i++) {
        const y = buf[idx]!;
        lp = y * 0.7 + lp * 0.3;
        buf[idx] = ch[i]! + lp * 0.84;
        acc[i]! += y;
        idx = (idx + 1) % len;
      }
    }
    for (const len of aps) {
      const buf = new Float32Array(len);
      let idx = 0;
      for (let i = 0; i < mix.n; i++) {
        const b = buf[idx]!;
        const x = acc[i]!;
        buf[idx] = x + b * 0.5;
        acc[i] = b - x * 0.5;
        idx = (idx + 1) % len;
      }
    }
    for (let i = 0; i < mix.n; i++) out[i]! += acc[i]! * 0.06;
  }
}

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

interface Style {
  bpm: number;
  root: number; // midi
  swing?: number;
  render: (c: Ctx, bar: number, barStart: number, step: number, sec: Section) => void;
  delay?: { beats: number; fb: number };
  reverb?: number;
}

interface Section {
  drums: boolean;
  full: boolean;
  bass: boolean;
  keys: boolean;
  energy: number; // 0..1 filter opening
}

const P = (s: string, i: number) => s[i % s.length] === "x";
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const chordAt = (root: number, deg: number, notes = [0, 2, 4, 6]) => notes.map((n) => root + MINOR[(deg + n) % 7]! + 12 * Math.floor((deg + n) / 7));

function makeStyles(): Record<string, Style> {
  return {
    "deep-house": {
      bpm: 122, root: 45, swing: 0.08, delay: { beats: 0.75, fb: 0.45 }, reverb: 1,
      render(c, bar, t, st, s) {
        const sp = 60 / 122 / 4;
        const time = t + st * sp;
        if (s.drums && st % 4 === 0) kick(c, time, 0.9, { decay: 0.38 });
        if (s.drums && st % 8 === 4) clap(c, time, 0.35, 0.1);
        if (s.drums && st % 4 === 2) noiseHit(c, time, 0.22, { decay: 0.05, cutoff: 7000, mode: "hp", pan: 0.3 });
        if (s.full && st % 2 === 1) noiseHit(c, time, 0.07, { decay: 0.015, cutoff: 9000, mode: "hp", pan: -0.35 });
        const prog = [0, 5, 3, 4][bar % 4]!;
        if (s.keys && (st === 2 || st === 9)) for (const n of chordAt(57, prog, [0, 2, 4, 6, 8])) tone(c, time, mtof(n), { wave: "saw", dur: sp * 1.6, g: 0.05, cutoff: 900 + 1600 * s.energy, envAmt: 1.4, envDecay: 0.12, voices: 2, detune: 0.01, send: 0.6, verb: 0.3, pan: 0.15 });
        if (s.bass && [0, 3, 6, 10, 14].includes(st)) tone(c, time, mtof(33 + MINOR[prog]!), { wave: "sine", dur: sp * 1.4, g: 0.38, cutoff: 400 });
      },
    },
    techno: {
      bpm: 132, root: 41, delay: { beats: 0.75, fb: 0.55 }, reverb: 1.2,
      render(c, bar, t, st, s) {
        const sp = 60 / 132 / 4;
        const time = t + st * sp;
        if (s.drums && st % 4 === 0) kick(c, time, 1, { f0: 130, f1: 44, decay: 0.5, drive: 2.4 });
        if (s.drums && st % 4 === 2) noiseHit(c, time, 0.2, { decay: 0.09, cutoff: 6000, mode: "hp", pan: 0.2 });
        if (s.full && st % 1 === 0) noiseHit(c, time, 0.05 + (st % 2) * 0.03, { decay: 0.012, cutoff: 10000, mode: "hp", pan: -0.25 });
        if (s.full && st === 4 && bar % 2 === 1) noiseHit(c, time, 0.25, { decay: 0.12, cutoff: 1800, mode: "bp", q: 2, verb: 0.6, pan: 0.4 });
        const seq = [0, 0, 7, 0, 0, 3, 0, 10, 0, 0, 7, 0, 12, 0, 3, 0];
        if (s.bass && st % 2 === 1) tone(c, time, mtof(29 + seq[st]!), { wave: "saw", dur: sp * 0.8, g: 0.2, cutoff: 180 + 700 * s.energy, envAmt: 2.5, envDecay: 0.06, q: 2.2 });
        if (s.keys && (st === 6 || st === 14)) tone(c, time, mtof(65 + (bar % 2 ? 3 : 0)), { wave: "square", dur: sp * 0.5, g: 0.06, cutoff: 1500 * s.energy + 300, envAmt: 2, envDecay: 0.05, send: 0.9, verb: 0.4, pan: -0.3 });
      },
    },
    "dub-techno": {
      bpm: 118, root: 43, delay: { beats: 0.75, fb: 0.7 }, reverb: 1.6,
      render(c, bar, t, st, s) {
        const sp = 60 / 118 / 4;
        const time = t + st * sp;
        if (s.drums && st % 4 === 0) kick(c, time, 0.85, { f0: 110, f1: 42, decay: 0.55, drive: 1.3 });
        if (s.drums && st % 4 === 2) noiseHit(c, time, 0.12, { decay: 0.06, cutoff: 5000, mode: "hp", pan: 0.25, verb: 0.2 });
        if (s.full && st % 2 === 1) noiseHit(c, time, 0.04, { decay: 0.02, cutoff: 8000, mode: "hp", pan: -0.4 });
        if (s.keys && (st === 3 || st === 11 || (st === 14 && bar % 2))) for (const n of chordAt(55, 0, [0, 2, 4, 6])) tone(c, time, mtof(n), { wave: "saw", dur: sp * 0.7, g: 0.05, cutoff: 500 + 900 * s.energy + 300 * Math.sin(bar / 3), envAmt: 1.2, envDecay: 0.08, voices: 2, send: 1.1, verb: 0.8, pan: 0.2 });
        if (s.bass && (st === 0 || st === 10)) tone(c, time, mtof(31), { wave: "sine", dur: sp * 3, g: 0.33, cutoff: 300 });
      },
    },
    "uk-garage": {
      bpm: 132, root: 46, swing: 0.17, delay: { beats: 0.5, fb: 0.35 }, reverb: 0.9,
      render(c, bar, t, st, s) {
        const sp = 60 / 132 / 4;
        const time = t + st * sp;
        if (s.drums && P("x.........x.....", st) && !(bar % 2 && st === 10)) kick(c, time, 0.9, { decay: 0.32 });
        if (s.drums && bar % 2 && st === 11) kick(c, time, 0.75, { decay: 0.28 });
        if (s.drums && (st === 4 || st === 12)) { clap(c, time, 0.3); noiseHit(c, time, 0.25, { decay: 0.09, cutoff: 2200, mode: "bp", tone: 190 }); }
        if (s.full && st % 2 === 1) noiseHit(c, time, 0.09, { decay: 0.02, cutoff: 9000, mode: "hp", pan: 0.35 });
        if (s.full && st % 4 === 2) noiseHit(c, time, 0.12, { decay: 0.11, cutoff: 7000, mode: "hp", pan: -0.3 });
        const prog = [0, 3, 5, 4][bar % 4]!;
        if (s.keys && [0, 3, 7, 10].includes(st)) for (const n of chordAt(58, prog, [0, 2, 4, 6])) tone(c, time, mtof(n), { wave: "square", dur: sp * 0.6, g: 0.035, cutoff: 1400 + 1200 * s.energy, envAmt: 1.5, envDecay: 0.05, voices: 2, send: 0.4, verb: 0.2 });
        if (s.bass && [0, 6, 10, 13].includes(st)) tone(c, time, mtof(34 + MINOR[prog]!), { wave: "sine", dur: sp * 1.8, g: 0.36, cutoff: 500, glideFrom: st === 13 ? mtof(46) : undefined });
      },
    },
    "drum-and-bass": {
      bpm: 172, root: 41, delay: { beats: 0.75, fb: 0.4 }, reverb: 1.3,
      render(c, bar, t, st, s) {
        const sp = 60 / 172 / 4;
        const time = t + st * sp;
        if (s.drums && P("x.........x.....", st)) kick(c, time, 0.9, { f0: 170, f1: 52, decay: 0.25, drive: 2 });
        if (s.drums && bar % 2 && st === 7) kick(c, time, 0.6, { decay: 0.2 });
        if (s.drums && (st === 4 || st === 12)) noiseHit(c, time, 0.5, { decay: 0.1, cutoff: 2600, mode: "bp", q: 0.9, tone: 220, verb: 0.25 });
        if (s.full && bar % 4 === 3 && st >= 13) noiseHit(c, time, 0.3, { decay: 0.05, cutoff: 3000, mode: "bp", tone: 240 });
        if (s.full && st % 2 === 0) noiseHit(c, time, 0.08, { decay: 0.015, cutoff: 10000, mode: "hp", pan: 0.3 });
        if (s.full && st % 4 === 2) noiseHit(c, time, 0.07, { decay: 0.04, cutoff: 8000, mode: "hp", pan: -0.3 });
        const bassNotes = [0, 0, 3, -2][bar % 4]!;
        if (s.bass && st === 0) tone(c, time, mtof(29 + bassNotes), { wave: "saw", dur: sp * 7, g: 0.16, cutoff: 260 + 500 * s.energy, voices: 2, detune: 0.02, lfoRate: 172 / 60 / 2, lfoDepth: 1.2 });
        if (s.bass && st === 8) tone(c, time, mtof(29 + bassNotes + (bar % 2 ? 7 : 0)), { wave: "saw", dur: sp * 7, g: 0.16, cutoff: 300 + 500 * s.energy, voices: 2, detune: 0.02, lfoRate: 172 / 60, lfoDepth: 1 });
        if (s.keys && st === 0 && bar % 2 === 0) for (const n of chordAt(57, [0, 5][bar % 4 ? 1 : 0]!, [0, 2, 4])) tone(c, time, mtof(n), { wave: "tri", dur: sp * 14, g: 0.04, attack: 0.4, release: 0.8, voices: 2, cutoff: 2400, verb: 0.9 });
      },
    },
    electro: {
      bpm: 128, root: 42, delay: { beats: 0.375, fb: 0.4 }, reverb: 0.8,
      render(c, bar, t, st, s) {
        const sp = 60 / 128 / 4;
        const time = t + st * sp;
        if (s.drums && P("x.....x...x.....", st)) kick(c, time, 1, { f0: 120, f1: 40, decay: 0.6, drive: 1.2 });
        if (s.drums && (st === 4 || st === 12)) clap(c, time, 0.4, 0, 0.35);
        if (s.full && st % 2 === 0) noiseHit(c, time, 0.07, { decay: 0.01, cutoff: 9000, mode: "hp", pan: 0.4 });
        if (s.full && (st === 7 || st === 15)) noiseHit(c, time, 0.15, { decay: 0.03, cutoff: 3500, mode: "bp", q: 3, tone: 900, pan: -0.4 });
        const seq = [0, 12, 0, 10, 0, 7, 12, 3, 0, 12, 0, 10, 15, 12, 7, 5];
        if (s.bass && st % 1 === 0) tone(c, time, mtof(30 + seq[st]!), { wave: "square", dur: sp * 0.6, g: 0.12, cutoff: 300 + 900 * s.energy, envAmt: 2, envDecay: 0.04, q: 1.6 });
        if (s.keys && st === 0 && bar % 2 === 0) tone(c, time, mtof(66), { wave: "saw", dur: sp * 12, g: 0.05, attack: 0.3, release: 0.6, voices: 3, detune: 0.015, cutoff: 1200 * s.energy + 400, send: 0.5, verb: 0.5, pan: 0.2 });
      },
    },
    breakbeat: {
      bpm: 134, root: 44, delay: { beats: 0.75, fb: 0.4 }, reverb: 1,
      render(c, bar, t, st, s) {
        const sp = 60 / 134 / 4;
        const time = t + st * sp;
        const k = bar % 2 ? "x.x.......x..x.." : "x.........x.....";
        if (s.drums && P(k, st)) kick(c, time, 0.9, { f0: 160, decay: 0.3, drive: 1.8 });
        if (s.drums && (st === 4 || st === 12 || (bar % 2 && st === 15))) noiseHit(c, time, st === 15 ? 0.25 : 0.45, { decay: 0.11, cutoff: 2400, mode: "bp", q: 0.8, tone: 200, verb: 0.3 });
        if (s.full && st % 2 === 0) noiseHit(c, time, 0.09, { decay: 0.02, cutoff: 8000, mode: "hp", pan: 0.3 });
        if (s.full && st === 14) noiseHit(c, time, 0.1, { decay: 0.15, cutoff: 6000, mode: "hp", pan: -0.3 });
        const prog = [0, 0, 5, 4][bar % 4]!;
        if (s.bass && [0, 3, 10, 11].includes(st)) tone(c, time, mtof(32 + MINOR[prog]!), { wave: "saw", dur: sp * 1.2, g: 0.18, cutoff: 350 + 600 * s.energy, envAmt: 2, envDecay: 0.08 });
        if (s.keys && [2, 6].includes(st) && bar % 2 === 0) for (const n of chordAt(56, prog, [0, 2, 4])) tone(c, time, mtof(n), { wave: "square", dur: sp * 0.5, g: 0.04, cutoff: 1800, envAmt: 2, envDecay: 0.05, send: 0.7, pan: 0.25 });
      },
    },
    "nu-disco": {
      bpm: 118, root: 45, delay: { beats: 0.5, fb: 0.3 }, reverb: 1,
      render(c, bar, t, st, s) {
        const sp = 60 / 118 / 4;
        const time = t + st * sp;
        if (s.drums && st % 4 === 0) kick(c, time, 0.85, { decay: 0.3 });
        if (s.drums && st % 8 === 4) { clap(c, time, 0.3); noiseHit(c, time, 0.25, { decay: 0.12, cutoff: 2000, mode: "bp", tone: 180 }); }
        if (s.full && st % 4 === 2) noiseHit(c, time, 0.16, { decay: 0.14, cutoff: 7000, mode: "hp", pan: 0.25 });
        if (s.full && st % 2 === 1) noiseHit(c, time, 0.05, { decay: 0.012, cutoff: 9000, mode: "hp", pan: -0.3 });
        const prog = [0, 3, 5, 6][bar % 4]!;
        const r = 33 + MINOR[prog]!;
        if (s.bass && st % 2 === 0) tone(c, time, mtof(st % 4 === 0 ? r : r + 12), { wave: "saw", dur: sp * 0.8, g: 0.17, cutoff: 500 + 700 * s.energy, envAmt: 1.5, envDecay: 0.05 });
        if (s.keys && [2, 6, 10, 14].includes(st)) for (const n of chordAt(57, prog, [0, 2, 4, 6])) tone(c, time, mtof(n), { wave: "saw", dur: sp * 0.4, g: 0.035, cutoff: 2600 * s.energy + 600, envAmt: 1, envDecay: 0.04, voices: 2, send: 0.3, pan: 0.3 });
        if (s.full && st === 0 && bar % 4 === 0) tone(c, time, mtof(81 + MINOR[prog]!), { wave: "tri", dur: sp * 6, g: 0.05, send: 0.6, verb: 0.4, pan: -0.3 });
      },
    },
    ambient: {
      bpm: 90, root: 50, delay: { beats: 1.5, fb: 0.6 }, reverb: 2,
      render(c, bar, t, st, s) {
        const sp = 60 / 90 / 4;
        const time = t + st * sp;
        const prog = [0, 5, 3, 6][Math.floor(bar / 2) % 4]!;
        if (st === 0 && bar % 2 === 0) for (const n of chordAt(50, prog, [0, 2, 4, 6])) tone(c, time, mtof(n), { wave: "tri", dur: sp * 30, g: 0.06, attack: 1.8, release: 2.5, voices: 2, detune: 0.008, cutoff: 1400 + 1200 * s.energy, verb: 1.2 });
        if (s.keys && [0, 3, 6, 10, 13].includes(st) && bar % 2 === 1) tone(c, time, mtof(74 + MINOR[(st + bar) % 7]!), { wave: "sine", dur: 0.08, g: 0.07, release: 0.9, send: 1.0, verb: 0.8, pan: (st % 3) * 0.3 - 0.3 });
        if (s.bass && st === 0 && bar % 4 === 0) tone(c, time, mtof(38 + MINOR[prog]!), { wave: "sine", dur: sp * 60, g: 0.18, attack: 1.5, release: 2 });
        if (s.drums && st === 8) noiseHit(c, time, 0.04, { decay: 0.4, cutoff: 3000, mode: "bp", verb: 1, pan: 0.5 });
      },
    },
    "acid-house": {
      bpm: 126, root: 45, delay: { beats: 0.75, fb: 0.45 }, reverb: 0.9,
      render(c, bar, t, st, s) {
        const sp = 60 / 126 / 4;
        const time = t + st * sp;
        if (s.drums && st % 4 === 0) kick(c, time, 0.95, { decay: 0.36, drive: 2 });
        if (s.drums && st % 8 === 4) clap(c, time, 0.33);
        if (s.full && st % 4 === 2) noiseHit(c, time, 0.18, { decay: 0.07, cutoff: 7000, mode: "hp", pan: 0.2 });
        if (s.full) noiseHit(c, time, 0.035, { decay: 0.01, cutoff: 10000, mode: "hp", pan: -0.3 });
        const seq = [0, 12, 0, 3, 0, 15, 12, 0, 7, 0, 10, 12, 0, 3, 5, 0];
        const acc = [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
        const sweep = 0.5 + 0.5 * Math.sin((bar / 8) * Math.PI);
        if (s.bass && P("xx.xx.xxx.xxx.xx", st)) tone(c, time, mtof(33 + seq[st]!), { wave: "saw", dur: sp * 0.85, g: 0.16 + acc[st]! * 0.06, cutoff: 250 + 2200 * sweep * s.energy, envAmt: 2.5 + acc[st]! * 2, envDecay: 0.07, q: 5.5, glideFrom: st % 5 === 0 ? mtof(45) : undefined, send: 0.2 });
      },
    },
    minimal: {
      bpm: 125, root: 43, delay: { beats: 0.375, fb: 0.5 }, reverb: 0.8,
      render(c, bar, t, st, s) {
        const sp = 60 / 125 / 4;
        const time = t + st * sp;
        if (s.drums && st % 4 === 0) kick(c, time, 0.85, { f0: 140, f1: 48, decay: 0.28, drive: 1.4 });
        if (s.drums && st % 4 === 2) noiseHit(c, time, 0.13, { decay: 0.03, cutoff: 8000, mode: "hp", pan: 0.3 });
        if (s.full && P("..x..x....x..x.x", st)) noiseHit(c, time, 0.18, { decay: 0.012, cutoff: 3200, mode: "bp", q: 6, tone: 1200 + (st % 3) * 300, pan: ((st % 4) - 1.5) * 0.4, send: 0.4 });
        if (s.full && st === 12 && bar % 2) noiseHit(c, time, 0.12, { decay: 0.05, cutoff: 1500, mode: "bp", q: 4, tone: 400, verb: 0.4 });
        if (s.bass && P("x..x......x..x..", st)) tone(c, time, mtof(31 + (st === 13 ? 3 : 0)), { wave: "sine", dur: sp * 1.2, g: 0.36, cutoff: 300 });
        if (s.keys && st === 6 && bar % 4 === 1) tone(c, time, mtof(67), { wave: "square", dur: sp * 0.3, g: 0.05, cutoff: 1800, envAmt: 2, envDecay: 0.03, send: 1, pan: -0.4 });
      },
    },
    dubstep: {
      bpm: 140, root: 41, delay: { beats: 0.75, fb: 0.55 }, reverb: 1.5,
      render(c, bar, t, st, s) {
        const sp = 60 / 140 / 4;
        const time = t + st * sp;
        if (s.drums && (st === 0 || (bar % 2 && st === 11))) kick(c, time, 1, { f0: 150, f1: 42, decay: 0.45, drive: 1.6 });
        if (s.drums && st === 8) noiseHit(c, time, 0.55, { decay: 0.14, cutoff: 2000, mode: "bp", q: 0.8, tone: 180, verb: 0.6 });
        if (s.full && st % 2 === 0) noiseHit(c, time, 0.06, { decay: 0.015, cutoff: 9000, mode: "hp", pan: 0.35 });
        if (s.full && st === 6) noiseHit(c, time, 0.1, { decay: 0.05, cutoff: 6000, mode: "hp", pan: -0.35 });
        if (s.bass && st === 0) tone(c, time, mtof(29 + [0, 0, -2, 3][bar % 4]!), { wave: "saw", dur: sp * 15.5, g: 0.17, cutoff: 150 + 300 * s.energy, voices: 2, detune: 0.01, lfoRate: (140 / 60) * (bar % 2 ? 2 : 1), lfoDepth: 4, q: 2 });
        if (s.keys && st === 4 && bar % 4 === 0) tone(c, time, mtof(65), { wave: "sine", dur: sp * 2, g: 0.06, release: 1, send: 1.1, verb: 0.9, pan: 0.3 });
      },
    },
    ...cratePieces(),
  };
}

/* The ten crate pieces (scripts/demo/pieces.ts): original compositions for this week's top ten. */
function cratePieces(): Record<string, Style> {
  return {
    "circuit-glide": {
      bpm: 128, root: 40, delay: { beats: 0.75, fb: 0.4 }, reverb: 0.9,
      render(c, bar, t, st, s) {
        const sp = 60 / 128 / 4;
        const time = t + st * sp;
        if (s.drums && P("x.....x...x.....", st)) kick(c, time, 0.95, { f0: 170, f1: 44, decay: 0.3, drive: 2.2 });
        if (s.drums && st % 8 === 4) noiseHit(c, time, 0.4, { decay: 0.06, cutoff: 2600, mode: "bp", q: 1.4, tone: 220, verb: 0.3 });
        if (s.full && st % 2 === 0) noiseHit(c, time, 0.07, { decay: 0.012, cutoff: 9500, mode: "hp", pan: st % 4 ? 0.3 : -0.2 });
        if (s.full && st === 14 && bar % 2) noiseHit(c, time, 0.12, { decay: 0.03, cutoff: 6000, mode: "hp", pan: 0.4, send: 0.5 });
        const line = [0, 0, 12, 0, 7, 0, 10, 0, 0, 3, 0, 12, 7, 0, 5, 3];
        if (s.bass && P("x.xxx.x.x.xxx.xx", st)) tone(c, time, mtof(28 + line[st]! + (bar % 4 === 3 ? 5 : 0)), { wave: "square", dur: sp * 0.7, g: 0.14, cutoff: 500 + 1400 * s.energy, envAmt: 1.8, envDecay: 0.05, q: 3 });
        if (s.keys && P("x..x..x...x..x..", st)) tone(c, time, mtof(64 + [0, 3, 7, 10, 12, 10, 7, 3][(bar * 2 + Math.floor(st / 4)) % 8]!), { wave: "saw", dur: sp * 0.5, g: 0.05, cutoff: 2200, voices: 3, detune: 0.014, send: 0.8, pan: 0.35 });
        if (s.keys && st === 0 && bar % 8 === 0) tone(c, time, mtof(76), { wave: "sine", dur: sp * 12, g: 0.04, attack: 0.4, release: 1.2, verb: 1, glideFrom: mtof(88), pan: -0.4 });
      },
    },
    "harbour-drive": {
      bpm: 130, root: 42, delay: { beats: 0.5, fb: 0.38 }, reverb: 1.1,
      render(c, bar, t, st, s) {
        const sp = 60 / 130 / 4;
        const time = t + st * sp;
        if (s.drums && st % 4 === 0) kick(c, time, 0.95, { f0: 140, f1: 45, decay: 0.38, drive: 1.8 });
        if (s.full && st % 4 === 2) noiseHit(c, time, 0.2, { decay: 0.09, cutoff: 7500, mode: "hp", pan: 0.15 });
        if (s.full && st % 8 === 4) clap(c, time, 0.28, -0.1, 0.35);
        if (s.drums && st % 2 === 1) noiseHit(c, time, 0.03, { decay: 0.008, cutoff: 11000, mode: "hp", pan: -0.35 });
        // Octave disco bass under a rolling techno pulse.
        const roots = [0, 0, 5, 3];
        if (s.bass && st % 2 === 0) tone(c, time, mtof(30 + roots[bar % 4]! + (st % 4 === 2 ? 12 : 0)), { wave: "saw", dur: sp * 0.9, g: 0.13, cutoff: 380 + 900 * s.energy, envAmt: 1.5, envDecay: 0.06, q: 1.6 });
        if (s.keys && (st === 3 || st === 10)) for (const n of chordAt(54 + roots[bar % 4]!, 0, [0, 2, 4])) tone(c, time, mtof(n), { wave: "square", dur: sp * 0.6, g: 0.035, cutoff: 1600 + 1200 * s.energy, send: 0.6, pan: 0.25 });
        if (s.keys && st === 0 && bar % 4 === 2) tone(c, time, mtof(78), { wave: "tri", dur: sp * 6, g: 0.05, release: 0.6, send: 1, verb: 0.5, pan: -0.3 });
      },
    },
    "slow-tide": {
      bpm: 92, root: 45, swing: 0.12, delay: { beats: 0.75, fb: 0.5 }, reverb: 1.4,
      render(c, bar, t, st, s) {
        const sp = 60 / 92 / 4;
        const time = t + st * sp;
        if (s.drums && P("x......x..x.....", st)) kick(c, time, 0.8, { f0: 110, f1: 46, decay: 0.32, drive: 1.2 });
        if (s.drums && st === 8) noiseHit(c, time, 0.32, { decay: 0.1, cutoff: 1800, mode: "bp", q: 0.9, tone: 190, verb: 0.7 });
        if (s.full && st % 2 === 0) noiseHit(c, time, 0.05 + (st % 4 === 2 ? 0.03 : 0), { decay: 0.02, cutoff: 8000, mode: "hp", pan: 0.25 });
        const prog = [0, 5, 3, 4];
        if (s.keys && st === 0) for (const n of chordAt(57, prog[bar % 4]!)) tone(c, time, mtof(n), { wave: "sine", dur: sp * 14, g: 0.05, attack: 0.02, release: 0.8, verb: 0.6, pan: (n % 3) * 0.2 - 0.2 });
        if (s.bass && P("x.....x...x.....", st)) tone(c, time, mtof(33 + MINOR[prog[bar % 4]!]!), { wave: "sine", dur: sp * 3, g: 0.3, cutoff: 400 });
        if (s.full && P("..x....x.x....x.", st) && bar % 2) tone(c, time, mtof(69 + [7, 10, 12, 14][st % 4]!), { wave: "tri", dur: sp * 0.8, g: 0.045, release: 0.3, send: 1, pan: -0.35 });
      },
    },
    "acid-lantern": {
      bpm: 124, root: 43, delay: { beats: 0.375, fb: 0.42 }, reverb: 0.85,
      render(c, bar, t, st, s) {
        const sp = 60 / 124 / 4;
        const time = t + st * sp;
        if (s.drums && st % 4 === 0) kick(c, time, 0.92, { decay: 0.34, drive: 1.9 });
        if (s.drums && st % 8 === 4) clap(c, time, 0.3, 0.1);
        if (s.full && st % 4 === 2) noiseHit(c, time, 0.16, { decay: 0.06, cutoff: 7000, mode: "hp", pan: -0.2 });
        if (s.full && P("x.xx", st)) noiseHit(c, time, 0.03, { decay: 0.01, cutoff: 10000, mode: "hp", pan: 0.3 });
        const seq = [0, 0, 7, 0, 12, 10, 0, 3, 0, 15, 0, 7, 10, 12, 0, 5];
        const slide = [0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0];
        const wobble = 0.5 + 0.5 * Math.sin((bar / 6) * Math.PI + 1);
        if (s.bass && P("xx.xxx.xx.xxx.xx", st)) tone(c, time, mtof(31 + seq[st]!), { wave: bar % 8 < 4 ? "saw" : "square", dur: sp * (slide[st] ? 1.05 : 0.6), g: 0.15, cutoff: 200 + 2600 * wobble * s.energy, envAmt: 3, envDecay: 0.06, q: 6.5, glideFrom: slide[st] ? mtof(31 + seq[(st + 15) % 16]!) : undefined, send: 0.25 });
        if (s.keys && st === 0 && bar % 4 === 0) for (const n of [55, 58, 62]) tone(c, time, mtof(n), { wave: "saw", dur: sp * 16, g: 0.025, attack: 0.6, release: 1, cutoff: 900, voices: 2, verb: 0.7 });
      },
    },
    "organ-bassline": {
      bpm: 136, root: 41, delay: { beats: 0.75, fb: 0.3 }, reverb: 0.8,
      render(c, bar, t, st, s) {
        const sp = 60 / 136 / 4;
        const time = t + st * sp;
        if (s.drums && st % 4 === 0) kick(c, time, 0.9, { f0: 155, f1: 50, decay: 0.26, drive: 1.6 });
        if (s.drums && st % 8 === 4) noiseHit(c, time, 0.36, { decay: 0.07, cutoff: 3000, mode: "bp", q: 1, tone: 240 });
        if (s.full && st % 4 === 2) noiseHit(c, time, 0.22, { decay: 0.05, cutoff: 8500, mode: "hp", pan: 0.2 });
        if (s.full && st % 2 === 1) noiseHit(c, time, 0.04, { decay: 0.012, cutoff: 9000, mode: "bp", q: 2, pan: -0.3 });
        // Wobbling organ-style bassline, two-bar phrase.
        const phrase = bar % 2 ? [0, 0, 3, 0, 5, 0, 3, 7] : [0, 0, 12, 0, 10, 0, 7, 5];
        if (s.bass && st % 2 === 0) tone(c, time, mtof(29 + phrase[st / 2]!), { wave: "square", dur: sp * 1.6, g: 0.13, cutoff: 300 + 1000 * s.energy, lfoRate: 136 / 60 * 2, lfoDepth: 1.6, q: 2.2, voices: 2, detune: 0.006 });
        if (s.keys && (st === 2 || st === 7 || st === 12)) for (const n of chordAt(53, bar % 4 === 3 ? 5 : 0, [0, 2, 4])) tone(c, time, mtof(n), { wave: "tri", dur: sp * 0.7, g: 0.045, cutoff: 3000, send: 0.4, pan: 0.3 });
      },
    },
    breakneck: {
      bpm: 170, root: 43, delay: { beats: 0.75, fb: 0.35 }, reverb: 1.2,
      render(c, bar, t, st, s) {
        const sp = 60 / 170 / 4;
        const time = t + st * sp;
        // A chopped, two-bar break pattern built from synthesised hits.
        const kicks = bar % 2 ? "x.....x...x....." : "x.x.......x.....";
        const snares = bar % 2 ? "....x..x.x..x..x" : "....x.......x...";
        if (s.drums && P(kicks, st)) kick(c, time, 0.85, { f0: 180, f1: 55, decay: 0.2, drive: 1.5 });
        if (s.drums && P(snares, st)) noiseHit(c, time, st % 4 === 0 ? 0.42 : 0.2, { decay: 0.07, cutoff: 3200, mode: "bp", q: 0.8, tone: 210, verb: 0.25 });
        if (s.full && st % 2 === 0) noiseHit(c, time, 0.05, { decay: 0.015, cutoff: 9500, mode: "hp", pan: 0.3 });
        if (s.full && st === 2 && bar % 4 === 3) noiseHit(c, time, 0.12, { decay: 0.25, cutoff: 7000, mode: "hp", pan: -0.4, verb: 0.5 });
        const notes = [0, 0, -2, 3];
        if (s.bass && st === 0) tone(c, time, mtof(31 + notes[Math.floor(bar / 2) % 4]!), { wave: "saw", dur: sp * 15, g: 0.12, voices: 2, detune: 0.018, cutoff: 260 + 500 * s.energy, lfoRate: 0.7, lfoDepth: 0.6 });
        if (s.keys && st === 0 && bar % 2 === 0) for (const n of chordAt(57, [0, 5, 3, 6][Math.floor(bar / 2) % 4]!, [0, 2, 4])) tone(c, time, mtof(n), { wave: "sine", dur: sp * 28, g: 0.035, attack: 0.5, release: 1.4, verb: 1, pan: (n % 2) * 0.5 - 0.25 });
      },
    },
    "halfstep-fog": {
      bpm: 140, root: 40, delay: { beats: 0.5, fb: 0.5 }, reverb: 1.6,
      render(c, bar, t, st, s) {
        const sp = 60 / 140 / 4;
        const time = t + st * sp;
        if (s.drums && (st === 0 || (bar % 4 === 3 && st === 14))) kick(c, time, 1, { f0: 140, f1: 40, decay: 0.5, drive: 1.4 });
        if (s.drums && st === 8) clap(c, time, 0.45, 0, 0.6);
        if (s.full && P("x.x.x.xxx.x.x.x.", st)) noiseHit(c, time, 0.045, { decay: 0.01, cutoff: 10000, mode: "hp", pan: -0.3 });
        if (s.full && st === 11) noiseHit(c, time, 0.08, { decay: 0.12, cutoff: 1200, mode: "bp", q: 3, tone: 330, send: 0.6, pan: 0.4 });
        const roots = [0, 0, 3, -2];
        if (s.bass && (st === 0 || st === 6)) tone(c, time, mtof(28 + roots[bar % 4]!), { wave: "sine", dur: sp * (st === 0 ? 5 : 8), g: 0.38, cutoff: 260 });
        if (s.bass && s.energy > 0.7 && st === 6 && bar % 2) tone(c, time, mtof(40 + roots[bar % 4]!), { wave: "saw", dur: sp * 8, g: 0.08, cutoff: 500, lfoRate: 140 / 60 * 3, lfoDepth: 3, q: 4 });
        if (s.keys && st === 0 && bar % 2 === 0) tone(c, time, mtof(64 + [0, 3, 7, 5][(bar / 2) % 4]!), { wave: "tri", dur: sp * 3, g: 0.05, release: 0.8, send: 1.2, verb: 0.6, pan: 0.35 });
      },
    },
    "shiver-funk": {
      bpm: 130, root: 44, swing: 0.1, delay: { beats: 0.75, fb: 0.35 }, reverb: 1,
      render(c, bar, t, st, s) {
        const sp = 60 / 130 / 4;
        const time = t + st * sp;
        if (s.drums && P("x...x...x...x..x", st)) kick(c, time, 0.85, { f0: 130, f1: 52, decay: 0.24, drive: 1.3 });
        if (s.drums && st % 8 === 4) noiseHit(c, time, 0.28, { decay: 0.05, cutoff: 4500, mode: "bp", q: 1.5, tone: 300 });
        // Syncopated tuned percussion.
        if (s.full && P("..x..x.x...x.x..", st)) noiseHit(c, time, 0.2, { decay: 0.04, cutoff: 900, mode: "bp", q: 5, tone: [180, 240, 320][st % 3], pan: ((st % 5) - 2) * 0.2 });
        if (s.full && st % 2 === 0) noiseHit(c, time, 0.04, { decay: 0.008, cutoff: 9000, mode: "hp", pan: 0.35 });
        if (s.full && st === 15 && bar % 2) noiseHit(c, time, 0.12, { decay: 0.02, cutoff: 3000, mode: "bp", q: 2, tone: 600, send: 0.6 });
        if (s.bass && P("x..x..x...x.x...", st)) tone(c, time, mtof(32 + [0, 0, 7, 0, 10][st % 5]!), { wave: "sine", dur: sp * 1.2, g: 0.3, cutoff: 500 });
        if (s.keys && (st === 6 || st === 14) && bar % 2 === 0) for (const n of chordAt(56, [0, 3][Math.floor(bar / 2) % 2]!, [0, 2, 4, 6])) tone(c, time, mtof(n), { wave: "square", dur: sp * 0.4, g: 0.03, cutoff: 2000, envAmt: 1.5, envDecay: 0.04, send: 0.7, pan: -0.2 });
      },
    },
    "garden-house": {
      bpm: 123, root: 45, swing: 0.06, delay: { beats: 0.75, fb: 0.4 }, reverb: 1.1,
      render(c, bar, t, st, s) {
        const sp = 60 / 123 / 4;
        const time = t + st * sp;
        if (s.drums && st % 4 === 0) kick(c, time, 0.9, { f0: 145, f1: 47, decay: 0.36, drive: 1.5 });
        if (s.drums && st % 8 === 4) clap(c, time, 0.3, 0.05, 0.4);
        if (s.full && st % 4 === 2) noiseHit(c, time, 0.2, { decay: 0.1, cutoff: 7000, mode: "hp", pan: 0.2 });
        if (s.full && P("x.xxx.xx", st)) noiseHit(c, time, 0.025, { decay: 0.008, cutoff: 11000, mode: "hp", pan: -0.25 });
        // Piano-like stabs: a bright attack (square) over a soft body (triangle).
        const prog = [0, 3, 5, 4];
        const chord = chordAt(57, prog[bar % 4]!);
        if (s.keys && P("x..x..x.....x...", st)) for (const n of chord) {
          tone(c, time, mtof(n), { wave: "tri", dur: sp * 1.4, g: 0.04, release: 0.3, send: 0.4, pan: 0.15 });
          tone(c, time, mtof(n + 12), { wave: "square", dur: sp * 0.15, g: 0.012, cutoff: 3500, envAmt: 2, envDecay: 0.02 });
        }
        if (s.bass && P("x.....x...x..x..", st)) tone(c, time, mtof(33 + MINOR[prog[bar % 4]!]!), { wave: "tri", dur: sp * 1.5, g: 0.3, cutoff: 600 });
        if (s.full && s.energy > 0.8 && st === 8 && bar % 4 === 1) tone(c, time, mtof(81), { wave: "sine", dur: sp * 4, g: 0.04, release: 1, verb: 0.9, send: 0.6, pan: -0.4 });
      },
    },
    lowlight: {
      bpm: 84, root: 38, delay: { beats: 1.5, fb: 0.55 }, reverb: 1.8,
      render(c, bar, t, st, s) {
        const sp = 60 / 84 / 4;
        const time = t + st * sp;
        if (s.drums && (st === 0 || st === 11)) kick(c, time, 0.6, { f0: 100, f1: 44, decay: 0.4, drive: 1 });
        if (s.drums && st === 8) noiseHit(c, time, 0.18, { decay: 0.16, cutoff: 1500, mode: "bp", q: 0.7, tone: 170, verb: 1 });
        if (s.full && st % 4 === 2) noiseHit(c, time, 0.035, { decay: 0.03, cutoff: 7000, mode: "hp", pan: 0.3, send: 0.3 });
        const prog = [0, 2, 5, 3];
        if (s.keys && st === 0 && bar % 2 === 0) for (const n of chordAt(50, prog[(bar / 2) % 4]!)) tone(c, time, mtof(n + 12), { wave: "saw", dur: sp * 30, g: 0.018, attack: 1.2, release: 2, cutoff: 1100, voices: 3, detune: 0.01, verb: 1.1, pan: (n % 4) * 0.2 - 0.3 });
        if (s.bass && st === 0) tone(c, time, mtof(26 + MINOR[prog[Math.floor(bar / 2) % 4]!]!), { wave: "sine", dur: sp * 14, g: 0.26, attack: 0.05, release: 0.5 });
        if (s.full && P("x.....x.....x...", st) && bar % 4 !== 3) tone(c, time, mtof(74 + [0, 3, 5, 7, 10, 7][(bar + st) % 6]!), { wave: "tri", dur: sp * 1.6, g: 0.04, release: 0.6, send: 1.2, pan: 0.4 });
      },
    },
  };
}

function arrangement(totalBars: number): Section[] {
  const out: Section[] = [];
  for (let b = 0; b < totalBars; b++) {
    const p = b / totalBars;
    if (p < 0.12) out.push({ drums: true, full: false, bass: false, keys: false, energy: 0.25 + p * 2 });
    else if (p < 0.3) out.push({ drums: true, full: true, bass: true, keys: p > 0.2, energy: 0.45 + (p - 0.12) * 1.5 });
    else if (p < 0.55) out.push({ drums: true, full: true, bass: true, keys: true, energy: 0.8 + 0.2 * Math.sin(b) });
    else if (p < 0.68) out.push({ drums: false, full: false, bass: false, keys: true, energy: 0.35 + (p - 0.55) * 3 });
    else if (p < 0.9) out.push({ drums: true, full: true, bass: true, keys: true, energy: 1 });
    else out.push({ drums: true, full: false, bass: true, keys: false, energy: 0.5 - (p - 0.9) * 3 });
  }
  return out;
}

function renderTrack(styleId: string, durationS: number, seed: number): Mix {
  const styles = makeStyles();
  const style = styles[styleId];
  if (!style) throw new Error(`Unknown style ${styleId}`);
  const n = Math.floor(durationS * SR);
  const c: Ctx = { mix: new Mix(n), send: new Mix(n), verb: new Mix(n), rng: new Rng(seed) };
  const barLen = (60 / style.bpm) * 4;
  const bars = Math.ceil(durationS / barLen);
  const sections = arrangement(bars);
  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * barLen;
    for (let st = 0; st < 16; st++) {
      const swing = style.swing && st % 2 === 1 ? style.swing * (barLen / 16) : 0;
      style.render(c, bar, t0 + swing, st, sections[bar]!);
      void swing;
    }
  }
  if (style.delay) applyDelay(c.mix, c.send, (60 / style.bpm) * style.delay.beats, style.delay.fb);
  applyReverb(c.mix, c.verb, style.reverb ?? 1);
  // Master: gentle saturation, fades, normalise to -1 dBFS.
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, i / (SR * 1.5), (n - i) / (SR * 3));
    c.mix.L[i] = Math.tanh(c.mix.L[i]! * 1.1) * fade;
    c.mix.R[i] = Math.tanh(c.mix.R[i]! * 1.1) * fade;
    peak = Math.max(peak, Math.abs(c.mix.L[i]!), Math.abs(c.mix.R[i]!));
  }
  const gain = peak > 0 ? 0.89 / peak : 1;
  for (let i = 0; i < n; i++) {
    c.mix.L[i]! *= gain;
    c.mix.R[i]! *= gain;
  }
  return c.mix;
}

function writeWav(file: string, mix: Mix) {
  const n = mix.n;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(mix.L[i]! * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(mix.R[i]! * 32767))), 46 + i * 4);
  }
  writeFileSync(file, buf);
}

function main() {
  const catalog = JSON.parse(readFileSync(path.join(ROOT, "fixtures/generated/demo-catalog.json"), "utf8")) as {
    recordings: Array<{ id: string; title: string; audioAsset: string | null; durationMs: number | null }>;
  };
  const playable = catalog.recordings.filter((r) => r.audioAsset);
  mkdirSync(OUT, { recursive: true });
  mkdirSync(TMP, { recursive: true });
  // Optional style ids to render (default: all). Files no recording references are removed.
  const only = new Set(process.argv.slice(2));
  const wanted = new Set(playable.map((r) => path.basename(r.audioAsset!)));
  for (const f of readdirSync(OUT)) if (f.endsWith(".mp3") && !wanted.has(f)) rmSync(path.join(OUT, f));
  playable.forEach((rec, i) => {
    const style = path.basename(rec.audioAsset!, ".mp3");
    if (only.size && !only.has(style)) return;
    const dur = (rec.durationMs ?? 100000) / 1000;
    const t = Date.now();
    const mix = renderTrack(style, dur, 1000 + i);
    const wav = path.join(TMP, `${style}.wav`);
    writeWav(wav, mix);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", wav, "-codec:a", "libmp3lame", "-b:a", "128k", "-metadata", `title=${rec.title} (CR4TES demo)`, "-metadata", "comment=Original synthesised demonstration audio, CC0-1.0", path.join(OUT, `${style}.mp3`)]);
    console.log(`${style}.mp3  ${dur.toFixed(1)}s  ${((Date.now() - t) / 1000).toFixed(1)}s render`);
  });
  rmSync(TMP, { recursive: true, force: true });
}
main();

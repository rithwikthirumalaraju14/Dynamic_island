import { useSettings } from "../state/settings";

/** Tiny synthesized UI sounds — no audio assets shipped. */
let ctx: AudioContext | null = null;

function tone(freq: number, start: number, dur: number, gain = 0.08, type: OscillatorType = "sine") {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, ctx.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.05);
}

const base = {
  pop: () => tone(880, 0, 0.09, 0.05, "triangle"),
  tick: () => tone(1400, 0, 0.03, 0.03, "square"),
  success: () => {
    tone(784, 0, 0.12);
    tone(1175, 0.08, 0.18);
  },
  /** Something didn't work: two soft notes going down. */
  error: () => {
    tone(440, 0, 0.12, 0.06, "triangle");
    tone(330, 0.1, 0.2, 0.06, "triangle");
  },
  chime: () => {
    tone(659, 0, 0.5);
    tone(880, 0.15, 0.5);
    tone(1319, 0.3, 0.8);
  },
};

const animals = {
  /** A cat: "mi-a-ow". The mouth goes from "ee" to "ah" to "ow" while the pitch rises and falls. */
  meow: () => {
    const p = 1 + (Math.random() - 0.5) * 0.12;
    voice({
      dur: 0.62,
      gain: 0.05,
      pitch: [[0, 560 * p], [0.14, 820 * p], [0.34, 760 * p], [0.62, 470 * p]],
      formants: [[0, 350, 2300], [0.16, 820, 1500], [0.4, 700, 1150], [0.62, 420, 820]],
      vibrato: 7,
      breath: 0.15,
    });
  },
  /** A panda: a short, nasal, wobbly bleat. */
  squeak: () => {
    const p = 1 + (Math.random() - 0.5) * 0.1;
    voice({ dur: 0.34, gain: 0.04, pitch: [[0, 900 * p], [0.1, 1150 * p], [0.34, 980 * p]], formants: [[0, 420, 2100], [0.34, 520, 1900]], vibrato: 14, breath: 0.1, nasal: true });
    voice({ dur: 0.22, gain: 0.03, at: 0.36, pitch: [[0, 1000 * p], [0.22, 880 * p]], formants: [[0, 420, 2000], [0.22, 480, 1800]], vibrato: 14, breath: 0.1, nasal: true });
  },
  /** A dog: "wuf-wuf". Two short barks that start high and drop fast, with a burst of breath. */
  woof: () => {
    const p = 1 + (Math.random() - 0.5) * 0.14;
    const bark = (at: number, k: number) =>
      voice({ at, dur: 0.17 * k, gain: 0.085, pitch: [[0, 430 * p * k], [0.035, 520 * p * k], [0.17 * k, 190 * p]], formants: [[0, 380, 820], [0.05, 620, 1150], [0.17 * k, 450, 900]], breath: 0.55, rough: true });
    bark(0, 1);
    bark(0.24, 0.9);
  },
};

/**
 * A small animal voice: a buzzing source with a pitch contour (like vocal cords), plus a puff of
 * breath, shaped by two resonances that move like a mouth (the vowel), with a quick soft attack.
 * Points are [seconds, Hz] (formants: [seconds, F1, F2]).
 */
function voice(o: { dur: number; gain: number; pitch: [number, number][]; formants: [number, number, number][]; at?: number; vibrato?: number; breath?: number; rough?: boolean; nasal?: boolean }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + (o.at ?? 0);
  const end = t0 + o.dur;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, t0);
  out.gain.linearRampToValueAtTime(o.gain, t0 + 0.018);
  out.gain.setValueAtTime(o.gain, t0 + o.dur * 0.55);
  out.gain.exponentialRampToValueAtTime(0.0001, end);
  // Soften the top so it never sounds like a synth.
  const soft = ctx.createBiquadFilter();
  soft.type = "lowpass";
  soft.frequency.value = o.nasal ? 3200 : 2600;
  out.connect(soft).connect(ctx.destination);

  // Two mouth resonances (and a nasal one for the panda), moving with the vowel.
  const bands = [1, 2].map((n) => {
    const f = ctx!.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = n === 1 ? 5 : 7;
    o.formants.forEach(([t, f1, f2], i) => (i === 0 ? f.frequency.setValueAtTime(n === 1 ? f1 : f2, t0 + t) : f.frequency.linearRampToValueAtTime(n === 1 ? f1 : f2, t0 + t)));
    const g = ctx!.createGain();
    g.gain.value = n === 1 ? 1 : 0.55;
    f.connect(g).connect(out);
    return f;
  });
  if (o.nasal) {
    const n = ctx.createBiquadFilter();
    n.type = "peaking";
    n.frequency.value = 2600;
    n.gain.value = 6;
    bands.push(n);
    n.connect(out);
  }

  // The voice itself.
  const src = ctx.createOscillator();
  src.type = "sawtooth";
  o.pitch.forEach(([t, f], i) => (i === 0 ? src.frequency.setValueAtTime(f, t0 + t) : src.frequency.exponentialRampToValueAtTime(f, t0 + t)));
  if (o.vibrato) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = o.vibrato;
    depth.gain.value = 9;
    lfo.connect(depth).connect(src.frequency);
    lfo.start(t0);
    lfo.stop(end + 0.05);
  }
  // A bark is rough: a second, slightly detuned source makes it growly rather than pure.
  const srcs = [src];
  if (o.rough) {
    const r = ctx.createOscillator();
    r.type = "square";
    o.pitch.forEach(([t, f], i) => (i === 0 ? r.frequency.setValueAtTime(f * 0.5, t0 + t) : r.frequency.exponentialRampToValueAtTime(f * 0.5, t0 + t)));
    const rg = ctx.createGain();
    rg.gain.value = 0.35;
    r.connect(rg);
    bands.forEach((b) => rg.connect(b));
    srcs.push(r);
  }
  bands.forEach((b) => src.connect(b));
  srcs.forEach((x) => {
    x.start(t0);
    x.stop(end + 0.05);
  });

  // A puff of breath at the start.
  if (o.breath) {
    const len = Math.floor(ctx.sampleRate * Math.min(0.12, o.dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const nz = ctx.createBufferSource();
    nz.buffer = buf;
    const ng = ctx.createGain();
    ng.gain.value = o.breath;
    nz.connect(ng);
    bands.forEach((b) => ng.connect(b));
    nz.start(t0);
  }
}

const sounds = { ...base, ...animals };

export type SoundName = keyof typeof sounds;

export function play(name: SoundName) {
  if (!useSettings.getState().sounds) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    sounds[name]();
  } catch {}
}

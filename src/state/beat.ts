/**
 * The beat: how loud what's playing is right now, turned into a pulse the glow and the faces
 * can move with. The level comes from Windows' output meter (Rust, ~20 a second, only while
 * something plays and something here wants it). It's written straight to CSS variables, so
 * nothing re-renders on every beat:
 *
 *   --level   0–1, the pulse (a beat jumps up quickly, then eases back)
 *   --beat    0–1, the same pulse for the glow, scaled by Settings → Appearance → "moves with the music"
 *
 * `useBeat` reads it for the few places that need a number (it ticks at most ~15 times a second).
 */
import { useEffect, useState } from "react";
import { api, on } from "../lib/bridge";
import { useLive } from "./live";
import { useMusic } from "./music";
import { useSettings } from "./settings";

let pulse = 0;
let avg = 0.2;
const root = () => document.documentElement.style;
const listeners = new Set<(v: number) => void>();

function write(v: number) {
  pulse = v;
  const amount = (useSettings.getState().glowBeat ?? 60) / 100;
  root().setProperty("--level", useSettings.getState().beatFace ? v.toFixed(3) : "0");
  root().setProperty("--beat", (v * amount).toFixed(3));
  listeners.forEach((f) => f(v));
}

/** One meter reading → the pulse: what stands out above the recent average, quick up, slow down. */
function feed(peak: number) {
  avg += (peak - avg) * 0.06;
  // What stands out above the running average is the beat; a little of the plain level keeps it alive.
  const lift = Math.max(0, peak - avg * 0.9) * 3.4 + peak * 0.12;
  const target = Math.min(1, lift);
  write(target > pulse ? pulse + (target - pulse) * 0.7 : pulse + (target - pulse) * 0.25);
}

/** Whether anything is playing (any app, or Discover). */
const playingNow = () => !!useLive.getState().media?.playing || useMusic.getState().status === "playing";
const wanted = () => {
  const s = useSettings.getState();
  return ((s.glowBeat ?? 60) > 0 || s.beatFace !== false) && playingNow();
};

export function startBeat() {
  let onNow = false;
  const sync = () => {
    const w = wanted();
    if (w === onNow) return;
    onNow = w;
    void api.setAudioMeter(w).catch(() => {});
    if (!w) write(0);
  };
  const offLevel = on("audio://level", (v) => (onNow ? feed(v) : undefined));
  const subs = [useLive.subscribe(sync), useMusic.subscribe(sync), useSettings.subscribe(sync)];
  sync();
  return () => {
    offLevel();
    subs.forEach((u) => u());
    void api.setAudioMeter(false).catch(() => {});
    write(0);
  };
}

/** The pulse as a number, for the rare place that can't use the CSS variable. */
export function useBeat(): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    let last = 0;
    const f = (x: number) => {
      const now = performance.now();
      if (now - last < 66 && x !== 0) return;
      last = now;
      setV(x);
    };
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return v;
}

/**
 * A little bit of physics for the hanging lines, so they behave like a real washing line: the cord
 * dips more under heavier pictures, bounces when something is pegged on, the pictures swing from
 * their pegs when the cursor brushes past, and a faint breeze keeps them alive.
 *
 * Everything runs in one requestAnimationFrame loop that writes straight to the DOM (the cord's
 * path and each item's transform), so React doesn't re-render 60 times a second.
 */
import { useEffect, useRef } from "react";
import { useSettings } from "../state/settings";

export type P = [number, number];

export interface RopeOpts {
  /** Peg positions along the line (page px), one per slot. */
  xs: number[];
  /** The cord's height with nothing on it, at x. */
  base: (x: number) => number;
  /** Where the cord is tied (hooks, a nail, the tab). */
  a: P;
  b: P;
  /** How heavy each slot's item is, 0–1 (an empty slot is 0). */
  loads: number[];
}

export interface RopeSim {
  /** Ref for an item's swinging wrapper (its transform origin should be the peg). */
  bind: (i: number) => (el: HTMLElement | null) => void;
  /** Ref for an SVG path that draws the cord (several can share it: cord, highlight). */
  cord: (el: SVGPathElement | null) => void;
  /** Give slot `i` a push: down (px/s) and sideways swing (deg/s). */
  kick: (i: number, vy: number, va: number) => void;
  /** The pointer moved over the line: items it brushes past swing. */
  brush: (x: number, y: number) => void;
  /** Ref for the pet riding the line (its feet are kept on the cord, and the cord dips under it). */
  rider: (el: HTMLElement | null) => void;
  /** What the pet does next. Resolves when it's done. */
  ride: (move: RiderMove) => Promise<void>;
  /** Where the pet is along the line (page px), or null while it's off it. */
  riderX: () => number | null;
  /** Where the line runs between, for the pet to pick a spot. */
  span: () => [number, number];
}

export type RiderMove =
  | { kind: "jump"; from: P; to: number }
  | { kind: "walk"; to: number }
  | { kind: "hop" }
  | { kind: "leave"; to: P };

/** The cord's height at x for the current state (pegs joined by a slightly sagging line). */
function cordAt(o: RopeOpts, dy: number[], x: number): number {
  const pts: P[] = [o.a, ...o.xs.map((px, i) => [px, o.base(px) + (dy[i] ?? 0)] as P), o.b].sort((p, q) => p[0] - q[0]);
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    if (x <= x1) {
      const u = (x - x0) / Math.max(1, x1 - x0);
      const sag = Math.min(6, Math.abs(x1 - x0) * 0.018) * 2 * 4 * u * (1 - u) * 0.5;
      return y0 + (y1 - y0) * u + sag;
    }
  }
  return pts[pts.length - 1][1];
}

/** How far (px) a full-weight item pulls its peg down. */
const LOAD_DIP = 9;

/** A smooth curve through the points (Catmull-Rom as cubic Béziers). */
function smooth(pts: P[]): string {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/** The cord through the pegs (with a little give between them), for the current state. */
export function cordPath(o: RopeOpts, dy: number[]): string {
  const pts: P[] = [o.a];
  let prev: P = o.a;
  const addMid = (next: P) => {
    // Between two pegs the cord hangs a touch lower, more so over a longer stretch.
    const span = Math.abs(next[0] - prev[0]);
    pts.push([(prev[0] + next[0]) / 2, (prev[1] + next[1]) / 2 + Math.min(6, span * 0.018)]);
  };
  o.xs.forEach((x, i) => {
    const p: P = [x, o.base(x) + (dy[i] ?? 0)];
    addMid(p);
    pts.push(p);
    prev = p;
  });
  addMid(o.b);
  pts.push(o.b);
  return smooth(pts);
}

export function useRope(opts: RopeOpts): RopeSim {
  const o = useRef(opts);
  o.current = opts;
  const calm = useSettings((s) => !!s.reduceMotion);
  const calmRef = useRef(calm);
  calmRef.current = calm;
  // The state of each peg: how far it has dropped (dy, vy) and how far its item swings (an, va).
  // It starts pulled taut, so the line drops into its sag with a bounce as it comes down.
  const st = useRef({ dy: [] as number[], vy: [] as number[], an: [] as number[], va: [] as number[] });
  const els = useRef<(HTMLElement | null)[]>([]);
  const cords = useRef(new Set<SVGPathElement>());
  const pointer = useRef<{ x: number; t: number } | null>(null);
  const sim = useRef<RopeSim | null>(null);
  // The pet on the line: where it is, and what it's doing right now.
  const rd = useRef<{ el: HTMLElement | null; mode: "off" | "stand" | "walk" | "jump" | "hop" | "leave"; x: number; y: number; t: number; dur: number; from: P; to: P; tx: number; done: (() => void) | null }>({
    el: null,
    mode: "off",
    x: 0,
    y: 0,
    t: 0,
    dur: 0,
    from: [0, 0],
    to: [0, 0],
    tx: 0,
    done: null,
  });

  if (!sim.current) {
    sim.current = {
      bind: () => () => {},
      cord: (el) => {
        if (el) {
          cords.current.add(el);
          el.setAttribute("d", cordPath(o.current, st.current.dy));
        }
      },
      kick: (i, vy, va) => {
        const s = st.current;
        if (i < 0 || i >= s.vy.length) return;
        s.vy[i] += vy;
        s.va[i] += va;
        // The neighbours feel it too, through the cord.
        if (i > 0) s.vy[i - 1] += vy * 0.35;
        if (i < s.vy.length - 1) s.vy[i + 1] += vy * 0.35;
      },
      brush: (x, y) => {
        const now = performance.now();
        const last = pointer.current;
        pointer.current = { x, t: now };
        if (!last || now - last.t > 120) return;
        const vx = ((x - last.x) / Math.max(1, now - last.t)) * 1000; // px/s
        const { xs, base } = o.current;
        const s = st.current;
        xs.forEach((px, i) => {
          const d = Math.abs(x - px);
          const top = base(px) + (s.dy[i] ?? 0);
          if (d > 80 || y < top - 12 || y > top + 150) return;
          const f = 1 - d / 80;
          // Brushing past nudges it the way the cursor went, like a hand through the washing.
          s.va[i] += Math.max(-46, Math.min(46, vx * 0.014 * f));
          s.vy[i] += Math.min(30, Math.abs(vx) * 0.004 * f);
        });
      },
      rider: (el) => {
        rd.current.el = el;
        if (el) el.style.opacity = rd.current.mode === "off" ? "0" : "1";
      },
      ride: (m) =>
        new Promise<void>((resolve) => {
          const r = rd.current;
          r.done?.();
          r.done = resolve;
          r.t = 0;
          if (m.kind === "jump") {
            r.mode = "jump";
            r.from = m.from;
            r.tx = m.to;
            r.dur = 0.62;
            r.x = m.from[0];
            r.y = m.from[1];
          } else if (m.kind === "walk") {
            if (r.mode === "off") return resolve();
            r.mode = "walk";
            r.tx = m.to;
          } else if (m.kind === "hop") {
            if (r.mode === "off") return resolve();
            r.mode = "hop";
            r.dur = 0.36;
          } else {
            if (r.mode === "off") return resolve();
            r.mode = "leave";
            r.from = [r.x, r.y];
            r.to = m.to;
            r.dur = 0.5;
          }
        }),
      riderX: () => (rd.current.mode === "off" ? null : rd.current.x),
      span: () => {
        const xs = o.current.xs;
        return [Math.min(...xs), Math.max(...xs)];
      },
    };
  }
  // Each render hands out fresh ref callbacks, so a picture that's leaving (and is still on screen
  // for its exit) can't unhook the one that took its slot.
  sim.current.bind = (i) => {
    let mine: HTMLElement | null = null;
    return (el) => {
      if (el) {
        mine = el;
        els.current[i] = el;
      } else if (els.current[i] === mine) els.current[i] = null;
    };
  };

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const { xs, loads } = o.current;
      const s = st.current;
      const n = xs.length;
      // Slots added (a longer line, more pictures): they start taut too.
      while (s.dy.length < n) {
        s.dy.push(-14);
        s.vy.push(0);
        s.an.push(0);
        s.va.push(0);
      }
      s.dy.length = s.vy.length = s.an.length = s.va.length = n;
      const quiet = calmRef.current;
      const t = now / 1000;
      // Two half-steps per frame keep the springs steady.
      for (let k = 0; k < 2; k++) {
        const h = dt / 2;
        // The pet weighs the cord down around where it stands.
        const r = rd.current;
        const onLine = r.mode === "stand" || r.mode === "walk" || r.mode === "hop";
        for (let i = 0; i < n; i++) {
          const near = onLine ? Math.max(0, 1 - Math.abs(xs[i] - r.x) / 90) : 0;
          const target = (loads[i] ?? 0) * LOAD_DIP + near * 7;
          const nb = ((s.dy[i - 1] ?? 0) + (s.dy[i + 1] ?? 0)) / 2;
          const ay = -170 * (s.dy[i] - target) - (quiet ? 26 : 9) * s.vy[i] + 55 * (nb - s.dy[i]);
          // A pendulum from the peg, with a whisper of breeze.
          const breeze = quiet ? 0 : 26 * (Math.sin(t * 0.83 + i * 1.71) * 0.8 + Math.sin(t * 2.1 + i * 0.57) * 0.35);
          const aa = -58 * s.an[i] - (quiet ? 12 : 3.1) * s.va[i] + breeze * (0.4 + (loads[i] ?? 0) * 0.6);
          s.vy[i] += ay * h;
          s.dy[i] += s.vy[i] * h;
          s.va[i] += aa * h;
          s.an[i] = Math.max(-16, Math.min(16, s.an[i] + s.va[i] * h));
        }
      }
      for (let i = 0; i < n; i++) {
        const el = els.current[i];
        if (el) el.style.transform = `translate3d(0, ${s.dy[i].toFixed(2)}px, 0) rotate(${s.an[i].toFixed(2)}deg)`;
      }
      const d = cordPath(o.current, s.dy);
      cords.current.forEach((c) => (c.isConnected ? c.setAttribute("d", d) : cords.current.delete(c)));
      // ---- the pet ----
      const r = rd.current;
      if (r.el && r.mode !== "off") {
        const at = (x: number) => cordAt(o.current, s.dy, x);
        const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
        let lift = 0;
        if (r.mode === "jump") {
          // Out of the notch in an arc, landing on its feet on the cord.
          r.t = Math.min(1, r.t + dt / r.dur);
          const u = ease(r.t);
          r.x = r.from[0] + (r.tx - r.from[0]) * u;
          r.y = r.from[1] + (at(r.x) - r.from[1]) * u;
          lift = 46 * 4 * r.t * (1 - r.t);
          if (r.t >= 1) {
            r.mode = "stand";
            // The cord gives under the landing.
            const i = xs.reduce((b, px, j) => (Math.abs(px - r.x) < Math.abs(xs[b] - r.x) ? j : b), 0);
            s.vy[i] += 90;
            r.done?.();
            r.done = null;
          }
        } else if (r.mode === "walk") {
          const step = 58 * dt;
          const left = r.tx - r.x;
          r.x += Math.sign(left) * Math.min(step, Math.abs(left));
          r.y = at(r.x);
          lift = Math.abs(Math.sin(t * 13)) * 2.2; // a little bounce in its step
          r.el.dataset.face = left < 0 ? "left" : "right";
          if (Math.abs(left) < 0.5) {
            r.mode = "stand";
            r.done?.();
            r.done = null;
          }
        } else if (r.mode === "hop") {
          r.t = Math.min(1, r.t + dt / r.dur);
          r.y = at(r.x);
          lift = 18 * 4 * r.t * (1 - r.t);
          if (r.t >= 1) {
            r.mode = "stand";
            const i = xs.reduce((b, px, j) => (Math.abs(px - r.x) < Math.abs(xs[b] - r.x) ? j : b), 0);
            s.vy[i] += 45;
            r.done?.();
            r.done = null;
          }
        } else if (r.mode === "leave") {
          // Back up into the notch.
          r.t = Math.min(1, r.t + dt / r.dur);
          const u = ease(r.t);
          r.x = r.from[0] + (r.to[0] - r.from[0]) * u;
          r.y = r.from[1] + (r.to[1] - r.from[1]) * u;
          lift = 40 * 4 * r.t * (1 - r.t);
          r.el.style.opacity = String(1 - Math.max(0, r.t - 0.75) * 4);
          if (r.t >= 1) {
            r.mode = "off";
            r.done?.();
            r.done = null;
          }
        } else r.y = at(r.x);
        if (r.mode !== "leave") r.el.style.opacity = "1";
        const w = r.el.offsetWidth;
        const h = r.el.offsetHeight;
        r.el.style.transform = `translate3d(${(r.x - w / 2).toFixed(1)}px, ${(r.y - h + 3 - lift).toFixed(1)}px, 0)`;
      } else if (r.el) r.el.style.opacity = "0";
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return sim.current;
}

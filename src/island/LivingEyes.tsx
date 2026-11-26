/**
 * The living notch: two eyes in the middle of the closed island. They follow the cursor anywhere
 * on screen, blink, glance around, smile when you hover, bob to music, widen when something
 * arrives, focus while the Workshop works, and doze off when you step away (waking with a hello).
 *
 * Cheap by design: the cursor arrives ~20×/s at most and drives springs (no React renders), and
 * every expression is a short transform on two small shapes.
 */
import { BEAT_STYLE, useFaceMood } from "../state/face";
import { AnimatePresence, motion, useSpring, useTransform, type MotionValue } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { on } from "../lib/bridge";
import { useActivities } from "../state/activities";
import { useLive } from "../state/live";
import { useSettings } from "../state/settings";
import { useWorkshop } from "../state/workshop";

/** Where the eyes sit in the island page (the closed pill's middle). */
const EYES_AT = { x: 380, y: 17 };

const useLife = create<{ away: boolean; cursor: [number, number] | null; target: [number, number] | null }>(() => ({ away: false, cursor: null, target: null }));

/** Something on the island wants the eyes' attention (a quick-bar button under the cursor), in
 *  page px; null gives them back to the cursor. */
export const lookAt = (p: [number, number] | null) => useLife.setState({ target: p });

/** Listens for the cursor and away-from-keyboard (the native side only sends them while the
 *  living notch is on). */
export function startLivingNotch() {
  const a = on("island://cursor", (p) => useLife.setState({ cursor: p }));
  const b = on("island://away", (away) => useLife.setState({ away }));
  return () => {
    a();
    b();
  };
}

/** Every expression the eyes can make. The notch uses the first five; the face in the open
 *  panel's header has the rest too (one for each tab). */
export type Mood = "open" | "happy" | "sleep" | "wow" | "focus" | "love" | "wink" | "curious" | "read" | "think" | "vibe";

export function LivingEyes() {
  const follow = useSettings((s) => s.livingNotchFollow);
  const tint = useSettings((s) => s.livingNotchColor);
  // Keep awake on: the eyes don't doze off either.
  const dozing = useLife((s) => s.away);
  const awake = useSettings((s) => s.keepAwake);
  const away = dozing && !awake;
  const music = useLive((s) => !!s.media?.playing);
  const working = useWorkshop((s) => !!s.job);
  const pops = useActivities((s) => s.transients.length);
  const [hover, setHover] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [wow, setWow] = useState(false);
  const [hello, setHello] = useState(false);
  const [blink, setBlink] = useState(false);

  useEffect(() => on("island://hover", setHover), []);

  // Something new popped up: a quick wide-eyed look.
  const lastPops = useRef(pops);
  useEffect(() => {
    if (pops > lastPops.current) {
      setWow(true);
      const t = setTimeout(() => setWow(false), 900);
      lastPops.current = pops;
      return () => clearTimeout(t);
    }
    lastPops.current = pops;
  }, [pops]);

  // Back from a break: blink awake, then say hello.
  const wasAway = useRef(away);
  useEffect(() => {
    if (wasAway.current && !away) {
      setHello(true);
      const t = setTimeout(() => setHello(false), 1800);
      wasAway.current = away;
      return () => clearTimeout(t);
    }
    wasAway.current = away;
  }, [away]);

  // Blinks every few seconds, sometimes twice.
  useEffect(() => {
    if (away) return;
    let t: ReturnType<typeof setTimeout>;
    const next = () => {
      t = setTimeout(() => {
        setBlink(true);
        setTimeout(() => setBlink(false), 110);
        if (Math.random() < 0.22) setTimeout(() => (setBlink(true), setTimeout(() => setBlink(false), 100)), 260);
        next();
      }, 2600 + Math.random() * 3800);
    };
    next();
    return () => clearTimeout(t);
  }, [away]);

  // On a quick-bar button they keep their eyes open, watching it, instead of the hover smile.
  const watching = useLife((s) => !!s.target);
  const shared = useFaceMood();
  const beat = useSettings((s) => s.beatFace !== false);
  const mood: Mood = away ? "sleep" : shared ?? (hello || (hover && !watching) ? "happy" : wow ? "wow" : working ? "focus" : "open");

  // Where they look: the cursor (springy), or a glance around when it hasn't moved for a while.
  const lx = useSpring(0, { stiffness: 260, damping: 22 });
  const ly = useSpring(0, { stiffness: 260, damping: 22 });
  useEffect(() => {
    let glance: ReturnType<typeof setTimeout> | undefined;
    let lastMove = Date.now();
    const aim = (x: number, y: number) => {
      lx.set(x);
      ly.set(y);
    };
    const look = (p: [number, number] | null, near = false) => {
      if (!p || !follow) return;
      lastMove = Date.now();
      const r = box.current?.getBoundingClientRect();
      const at = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : EYES_AT;
      const dx = p[0] - at.x;
      const dy = p[1] - at.y;
      // Ease out with distance: a little movement nearby, all the way over at the screen's edge.
      const k = (d: number, r: number) => Math.sign(d) * Math.min(1, Math.sqrt(Math.abs(d) / r));
      // Something right under the notch (a quick-bar button): a closer range, so they clearly look at it.
      aim(k(dx, near ? 150 : 900), Math.max(-0.4, k(dy, near ? 60 : 700)));
    };
    look(useLife.getState().cursor);
    // A target (a quick-bar button) wins over the cursor while it's set.
    const off = useLife.subscribe((s, prev) => {
      if (s.target) return s.target !== prev.target && look(s.target, true);
      if (s.cursor !== prev.cursor || prev.target) look(s.cursor);
    });
    const wander = () => {
      glance = setTimeout(() => {
        if (Date.now() - lastMove > 5000) {
          aim((Math.random() * 2 - 1) * 0.8, Math.random() * 0.6);
          setTimeout(() => Date.now() - lastMove > 5000 && aim(0, 0.2), 1300);
        }
        wander();
      }, 4500 + Math.random() * 4000);
    };
    wander();
    return () => {
      off();
      clearTimeout(glance);
    };
  }, [follow, lx, ly]);
  // Working: eyes down on the job (the cursor takes them back when it moves).
  useEffect(() => {
    if (mood !== "focus") return;
    lx.set(0);
    ly.set(0.7);
  }, [mood, lx, ly]);

  const color = tint === "accent" ? "var(--accent)" : "#f4f6ff";
  return (
    <motion.div
      ref={box}
      className="pointer-events-none absolute top-1/2 left-1/2 h-[18px] w-[46px] -translate-x-1/2 -translate-y-1/2"
      initial={{ opacity: 0, scale: 0.6 }}
      animate={music && mood === "open" ? (beat ? { opacity: 1, scale: 1, y: 0, rotate: [-2, 2, -2] } : { opacity: 1, scale: 1, y: [0, -1.4, 0], rotate: [-2, 2, -2] }) : { opacity: 1, scale: 1, y: 0, rotate: 0 }}
      exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.15 } }}
      transition={music && mood === "open" ? { duration: 1.05, repeat: Infinity, ease: "easeInOut" } : { type: "spring", stiffness: 420, damping: 26 }}
      style={{ color, filter: `drop-shadow(0 0 4px color-mix(in oklab, ${color} 55%, transparent))` }}
    >
      <svg viewBox="0 0 46 18" className="h-full w-full overflow-visible" style={BEAT_STYLE}>
        <Eye cx={14} side={-1} mood={mood} blink={blink} lx={lx} ly={ly} />
        <Eye cx={32} side={1} mood={mood} blink={blink} lx={lx} ly={ly} />
      </svg>
      <AnimatePresence>{mood === "sleep" && <Zzz />}</AnimatePresence>
    </motion.div>
  );
}

export function Eye({ cx, side, mood, blink, lx, ly }: { cx: number; side: -1 | 1; mood: Mood; blink: boolean; lx: MotionValue<number>; ly: MotionValue<number> }) {
  // Both eyes move together and keep the same shape; looking aside they also come a little
  // closer (like a face turning), so the pair stays in step.
  const x = useTransform(lx, (v) => v * 6.2 - side * Math.abs(v) * 1.1);
  const y = useTransform(ly, (v) => v * 3);
  // A wink: one eye smiles shut, the other stays open.
  const shape: "open" | "arc" | "lid" | "heart" =
    mood === "love" ? "heart" : mood === "happy" || mood === "vibe" || (mood === "wink" && side === 1) ? "arc" : mood === "sleep" ? "lid" : "open";
  const open = shape === "open";
  const scaleY = blink && open
    ? 0.1
    : mood === "wow" ? 1.22
    : mood === "focus" ? 0.55
    : mood === "read" ? 0.62
    : mood === "think" ? 0.78
    : mood === "curious" ? (side === 1 ? 1.16 : 0.86)
    : 1;
  return (
    <motion.g style={{ x, y }}>
      <AnimatePresence initial={false} mode="popLayout">
        {shape === "heart" ? (
          <motion.path
            key="heart"
            d={`M${cx} 14.2 C${cx - 6.6} 9.6 ${cx - 5.2} 2.8 ${cx} 6.4 C${cx + 5.2} 2.8 ${cx + 6.6} 9.6 ${cx} 14.2 Z`}
            fill="currentColor"
            initial={{ scale: 0.2, opacity: 0 }}
            animate={{ scale: [1, 1.14, 1], opacity: 1 }}
            exit={{ scale: 0.2, opacity: 0, transition: { duration: 0.1 } }}
            transition={{ scale: { duration: 0.9, repeat: Infinity, ease: "easeInOut" }, opacity: { duration: 0.15 } }}
            style={{ originX: `${cx}px`, originY: "9px" }}
          />
        ) : open ? (
          <motion.rect
            key="open"
            x={cx - 4}
            y={3}
            width={8}
            height={12}
            rx={4}
            fill="currentColor"
            initial={{ scaleY: 0.1, opacity: 0 }}
            animate={{ scaleY, opacity: 1 }}
            exit={{ scaleY: 0.1, opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: blink ? 0.06 : 0.18, ease: "easeOut" }}
            style={{ originX: `${cx}px`, originY: "9px" }}
          />
        ) : (
          <motion.path
            key={shape}
            // Happy: ^ ^. Asleep: gently closed lids.
            d={shape === "arc" ? `M${cx - 4.6} 11 Q${cx} 3.6 ${cx + 4.6} 11` : `M${cx - 4.4} 9 Q${cx} 12.6 ${cx + 4.4} 9`}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.6}
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1, y: mood === "sleep" ? [0, 0.6, 0] : 0 }}
            exit={{ opacity: 0, transition: { duration: 0.08 } }}
            transition={mood === "sleep" ? { pathLength: { duration: 0.3 }, opacity: { duration: 0.2 }, y: { duration: 3.6, repeat: Infinity, ease: "easeInOut" } } : { duration: 0.22, ease: "easeOut" }}
          />
        )}
      </AnimatePresence>
    </motion.g>
  );
}

/** A small "z" drifting up now and then while it dozes. */
function Zzz() {
  return (
    <motion.span
      className="absolute -top-1 -right-2 text-[8px] font-bold"
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 0.9, 0], y: [2, -6], x: [0, 3] }}
      exit={{ opacity: 0 }}
      transition={{ duration: 2.8, repeat: Infinity, repeatDelay: 1.2, ease: "easeOut" }}
    >
      z
    </motion.span>
  );
}

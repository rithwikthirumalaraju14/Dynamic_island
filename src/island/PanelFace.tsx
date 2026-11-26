/**
 * A small face in the open island's header that keeps you company as you move around: the two
 * eyes (or, with the pet on, the pet's head) make a different face for each tab and look at what
 * you're pointing at.
 *
 *   Home: pleased to see you · Now playing: vibing to the music · Plan: reading down the list ·
 *   Library: curious, glancing around · Tools: concentrating (more so while a job runs) ·
 *   Focus: focused while the timer runs, thoughtful otherwise · Activity: wide-eyed when
 *   something waits for you, and it keeps glancing at the tab · Pet: hearts · Settings: thinking ·
 *   Shortcuts: a wink.
 *
 * Click it and it's delighted. It's also a hint: what's waiting for you, it looks at.
 */
import { motion, useSpring } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { groupOf } from "../modules/groups";
import { PetSvg } from "../pet/PetSvg";
import { useAgents } from "../state/agents";
import { useAlerts } from "../state/alerts";
import { useIsland } from "../state/island";
import { useLive } from "../state/live";
import { paletteOf, usePet, type Pose } from "../state/pet";
import { useSettings } from "../state/settings";
import { useTimer } from "../state/timer";
import { useWorkshop } from "../state/workshop";
import { Eye, type Mood } from "./LivingEyes";
import { BEAT_STYLE, useFaceMood } from "../state/face";

type Spot = "home" | "music" | "plan" | "stash" | "tools" | "focus" | "activity" | "pet" | "settings" | "help";

const EYES: Record<Spot, Mood> = { home: "open", music: "vibe", plan: "read", stash: "curious", tools: "focus", focus: "think", activity: "read", pet: "love", settings: "think", help: "wink" };
const POSES: Record<Spot, Pose> = { home: "idle", music: "dance", plan: "curious", stash: "curious", tools: "work", focus: "idle", activity: "curious", pet: "love", settings: "curious", help: "happy" };

/** Centre of an element, in page px. */
const centre = (el: Element): [number, number] => {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
};

export function PanelFace() {
  const petOn = useSettings((s) => s.petEnabled);
  const eyesOn = useSettings((s) => s.livingNotch);
  const active = useIsland((s) => s.active);
  const settingsOpen = useIsland((s) => s.settingsOpen);
  const helpOpen = useIsland((s) => s.helpOpen);
  const playing = useLive((s) => !!s.media?.playing);
  const timing = useTimer((s) => s.running);
  const working = useWorkshop((s) => !!s.job);
  // Something waiting for you: an agent asking, or unread notifications.
  const asking = useAgents((s) => Object.keys(s.asks).length > 0);
  const unread = useAlerts((s) => s.alerts.some((a) => !a.read && a.source !== "agent"));
  const waiting = asking || unread;
  const spot: Spot = helpOpen ? "help" : settingsOpen ? "settings" : (groupOf(active).id as Spot);

  // A moment of joy: arriving on a tab, or being clicked.
  const [flash, setFlash] = useState<Mood | null>(null);
  const flashFor = (m: Mood, ms: number) => {
    setFlash(m);
    clearTimeout(flashT.current);
    flashT.current = setTimeout(() => setFlash(null), ms);
  };
  const flashT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    if (spot === "home") flashFor("happy", 900);
  }, [spot]);
  const [hoverFace, setHoverFace] = useState(false);

  let mood: Mood = EYES[spot] ?? "open";
  if (spot === "music" && !playing) mood = "open";
  if (spot === "focus" && timing) mood = "focus";
  if (spot === "tools") mood = working ? "focus" : "curious";
  if (spot === "activity" && waiting) mood = "wow";
  if (hoverFace) mood = "happy";
  if (flash) mood = flash;
  // Something you just did (a like, a skip…): every face shows it.
  const shared = useFaceMood();
  if (shared) mood = shared;

  let pose: Pose = POSES[spot] ?? "idle";
  if (spot === "music" && !playing) pose = "idle";
  if (spot === "focus" && timing) pose = "work";
  if (spot === "activity" && waiting) pose = "excited";
  if (spot === "tools" && !working) pose = "curious";
  if (hoverFace) pose = "happy";
  if (flash) pose = flash === "love" ? "love" : "happy";
  if (shared) pose = shared === "love" ? "love" : shared === "wow" ? "excited" : shared === "think" ? "curious" : shared === "vibe" ? "dance" : "happy";

  // ---- where it looks ----
  const box = useRef<HTMLDivElement>(null);
  const lx = useSpring(0, { stiffness: 240, damping: 22 });
  const ly = useSpring(0, { stiffness: 240, damping: 22 });
  const [look, setLook] = useState({ x: 0, y: 0 });
  const hovered = useRef<Element | null>(null);
  const aim = (x: number, y: number) => {
    lx.set(x);
    ly.set(y);
    setLook((l) => (Math.abs(l.x - x) + Math.abs(l.y - y) > 0.08 ? { x, y } : l));
  };
  const aimAt = (p: [number, number], range = 260) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const dx = p[0] - (r.left + r.width / 2);
    const dy = p[1] - (r.top + r.height / 2);
    const k = (d: number, s: number) => Math.sign(d) * Math.min(1, Math.sqrt(Math.abs(d) / s));
    aim(k(dx, range), Math.max(-0.5, k(dy, 140)));
  };

  // What you point at in the header (a tab, Settings, Shortcuts…) gets looked at.
  useEffect(() => {
    const bar = box.current?.closest("[data-tour='tabbar']");
    if (!bar) return;
    const over = (e: Event) => {
      const el = (e.target as Element).closest("button");
      hovered.current = el;
      if (hovered.current) aimAt(centre(hovered.current), 320);
    };
    const out = () => (hovered.current = null);
    bar.addEventListener("pointerover", over);
    bar.addEventListener("pointerleave", out);
    return () => {
      bar.removeEventListener("pointerover", over);
      bar.removeEventListener("pointerleave", out);
    };
  }, []);

  // Otherwise: the cursor, or what the tab calls for.
  useEffect(() => {
    let t: ReturnType<typeof setInterval> | undefined;
    let lastMove = 0;
    const onMove = (e: PointerEvent) => {
      lastMove = Date.now();
      if (!hovered.current && mood !== "read") aimAt([e.clientX, e.clientY], 520);
    };
    window.addEventListener("pointermove", onMove);
    const idle = () => Date.now() - lastMove > 1800 && !hovered.current;
    if (mood === "read") {
      // Reading down a list: left to right, then the next line.
      let line = 0;
      let x = -0.6;
      t = setInterval(() => {
        if (hovered.current) return;
        x += 0.3;
        if (x > 0.6) {
          x = -0.6;
          line = (line + 1) % 3;
        }
        aim(x, 0.35 + line * 0.18);
      }, 260);
    } else if (mood === "think") {
      aim(0.55, -0.55);
      t = setInterval(() => idle() && aim(0.55 * (Math.random() < 0.5 ? 1 : -1), -0.55), 2600);
    } else if (mood === "curious") {
      t = setInterval(() => idle() && aim(Math.random() * 1.6 - 0.8, Math.random() * 0.8 - 0.2), 1400);
    } else if (mood === "wow" && spot === "activity") {
      // Something is waiting: keep glancing at it.
      t = setInterval(() => {
        const tab = document.querySelector("[data-tab='activity']");
        if (tab && idle()) aimAt(centre(tab), 320);
      }, 1500);
    } else if (waiting && spot !== "activity") {
      // Elsewhere, it peeks at the Activity tab now and then: there's something there for you.
      t = setInterval(() => {
        const tab = document.querySelector("[data-tab='activity']");
        if (!tab || !idle()) return;
        aimAt(centre(tab), 320);
        setTimeout(() => idle() && aim(0, 0.1), 900);
      }, 4200);
    } else if (mood === "focus" || mood === "love" || mood === "vibe") {
      aim(0, mood === "focus" ? 0.6 : 0);
    }
    return () => {
      window.removeEventListener("pointermove", onMove);
      clearInterval(t);
    };
  }, [mood, spot, waiting]);

  // Blinks now and then.
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const next = () =>
      (t = setTimeout(() => {
        setBlink(true);
        setTimeout(() => setBlink(false), 110);
        next();
      }, 2400 + Math.random() * 3600));
    next();
    return () => clearTimeout(t);
  }, []);

  const pet = usePet();
  if (!petOn && !eyesOn) return null;
  const tint = useSettings.getState().livingNotchColor === "accent" ? "var(--accent)" : "#f4f6ff";
  const vibing = (petOn ? pose === "dance" : mood === "vibe");
  // With the beat on, the music itself moves it (in step with the eyes on the notch); only a sway here.
  const beat = useSettings((s) => s.beatFace !== false);
  return (
    <motion.div
      ref={box}
      role="img"
      aria-label={petOn ? `${pet.name || "Your pet"}` : "The island's eyes"}
      title={petOn ? `${pet.name || "Your pet"} · click to say hi` : "Click to say hi"}
      onClick={() => flashFor(petOn ? "love" : Math.random() < 0.5 ? "love" : "wink", 1300)}
      onPointerEnter={() => setHoverFace(true)}
      onPointerLeave={() => setHoverFace(false)}
      className="relative mr-1 grid h-8 w-[46px] shrink-0 cursor-pointer place-items-center"
      animate={vibing ? (beat ? { y: 0, rotate: [-3, 3, -3] } : { y: [0, -1.6, 0], rotate: [-3, 3, -3] }) : { y: 0, rotate: 0 }}
      transition={vibing ? { duration: 1.05, repeat: Infinity, ease: "easeInOut" } : { type: "spring", stiffness: 400, damping: 24 }}
      whileTap={{ scale: 0.9 }}
    >
      {petOn ? (
        <span className="block h-[28px] w-[34px]" style={BEAT_STYLE}>
          <PetSvg kind={pet.kind} pose={pose} palette={paletteOf(pet.kind, pet.palette)} accessory="none" variant="head" look={look} />
        </span>
      ) : (
        <svg viewBox="0 0 46 18" className="h-[16px] w-[40px] overflow-visible" style={{ ...BEAT_STYLE, color: tint, filter: `drop-shadow(0 0 4px color-mix(in oklab, ${tint} 50%, transparent))` }}>
          <Eye cx={14} side={-1} mood={mood} blink={blink} lx={lx} ly={ly} />
          <Eye cx={32} side={1} mood={mood} blink={blink} lx={lx} ly={ly} />
        </svg>
      )}
    </motion.div>
  );
}

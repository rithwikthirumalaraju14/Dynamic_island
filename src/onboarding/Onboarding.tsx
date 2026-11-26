/**
 * First run: a welcome that offers the tour, then (after the first lesson, or straight away if
 * skipped) choosing and naming your pet, then what the closed notch shows, with a live preview.
 * Drawn over the open island; shown once.
 */
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Bot, Check, ClipboardList, Clock, Dices, Eye, ListTodo, MousePointerClick, Music2, PawPrint, Play, X, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { play } from "../lib/sound";
import { cx } from "../lib/util";
import { CollapsedContent, IDLE_H, idleWidth } from "../island/Collapsed";
import { DEFAULT_QUICK, QUICK, type QuickId } from "../island/QuickBar";
import { PetSvg } from "../pet/PetSvg";
import { SPECIES, SPECIES_IDS } from "../pet/species";
import { petReact } from "../state/buddy";
import { useIsland } from "../state/island";
import { PALETTES, paletteOf, usePet } from "../state/pet";
import { useSettings, type PetKind } from "../state/settings";
import { toast } from "../state/toast";
import { useTour, type OnboardingStage } from "../state/tour";
import { startLevel } from "../tour/engine";
import { LEVELS } from "../tour/levels";
import { spring } from "../ui/primitives";

const NAMES: Record<PetKind, string[]> = {
  cat: ["Tom", "Mochi", "Miso", "Luna", "Tofu", "Pumpkin"],
  dog: ["Biscuit", "Mango", "Pepper", "Waffles", "Scout"],
  panda: ["Bao", "Dumpling", "Momo", "Bamboo", "Pudding"],
  orb: ["Nova", "Pixel", "Comet", "Lumen", "Echo"],
};
const SUGGESTED = new Set(Object.values(NAMES).flat());

// ───────────────────────── flow ─────────────────────────

let holding = false;
const setStage = (onboarding: OnboardingStage) => useTour.setState({ onboarding });

function holdOpen() {
  const island = useIsland.getState();
  island.expand("home", null, true);
  if (!holding) island.hold(1);
  holding = true;
}

function letGo() {
  if (holding) useIsland.getState().hold(-1);
  holding = false;
}

/** Called once the saved state has loaded: shows whatever stage the first run is at. */
export function startOnboarding() {
  const t = useTour.getState();
  // Quit halfway through the first lesson: carry on with the pet.
  if (t.onboarding === "tour" && !t.running) setStage("pet");
  const timer = setTimeout(() => {
    const stage = useTour.getState().onboarding;
    if (stage === "welcome" || stage === "pet" || stage === "notch") holdOpen();
  }, 900);
  // The first lesson ended (finished or left): time to pick the pet.
  const off = useTour.subscribe((s, prev) => {
    if (s.onboarding === "tour" && prev.running && !s.running) {
      setStage("pet");
      holdOpen();
    }
  });
  return () => {
    clearTimeout(timer);
    off();
    letGo();
  };
}

function takeTour() {
  setStage("tour");
  letGo();
  useTour.setState({ offered: true });
  startLevel(LEVELS[0].id);
}

function skipTour() {
  useTour.setState({ offered: true });
  setStage("pet");
}

function finish(name: string) {
  setStage("done");
  letGo();
  useIsland.getState().setActive("home");
  const kind = usePet.getState().kind;
  play(SPECIES[kind].sound);
  petReact("excited", 2600, SPECIES[kind].hello);
  toast(`Say hi to ${name}`);
}

/** Leave the first-run screens for good (the pet keeps its default name; both are in Settings). */
function skipAll() {
  useTour.setState({ offered: true });
  finish(usePet.getState().name || "Tom");
}

// ───────────────────────── screens ─────────────────────────

export function Onboarding() {
  const stage = useTour((s) => s.onboarding);
  const running = useTour((s) => !!s.running);
  const show = (stage === "welcome" || stage === "pet" || stage === "notch") && !running;
  // Esc always gets you out: nobody should feel stuck in the intro.
  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && skipAll();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [show]);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key={stage}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
          className="absolute inset-0 z-40 bg-island"
          style={{ background: "radial-gradient(90% 70% at 50% 0%, color-mix(in oklab, var(--accent) 16%, #09090c) 0%, #070709 70%)" }}
        >
          {stage === "welcome" ? <Welcome /> : stage === "pet" ? <PetSetup /> : <NotchSetup />}
          <button
            onClick={skipAll}
            title="Skip setup (Esc)"
            className="absolute top-3 right-3 flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-ink-3 transition-colors hover:bg-white/8 hover:text-ink"
          >
            Skip setup <X size={12} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const rise = (i: number) => ({ initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0, transition: { ...spring, delay: 0.08 + i * 0.06 } } });

function Welcome() {
  const pet = usePet();
  const features = [
    { icon: Music2, label: "Music" },
    { icon: ListTodo, label: "Tasks & calendar" },
    { icon: ClipboardList, label: "Clipboard" },
    { icon: Bot, label: "Coding agents" },
  ];
  return (
    <div className="flex h-full flex-col items-center justify-center px-10 text-center">
      <motion.div {...rise(0)} className="h-[92px] w-[110px]">
        <PetSvg kind={pet.kind} pose="happy" palette={paletteOf(pet.kind, pet.palette)} accessory="none" />
      </motion.div>
      <motion.h1 {...rise(1)} className="mt-3 font-display text-[24px] leading-tight font-semibold tracking-tight">
        Welcome to My Island
      </motion.h1>
      <motion.p {...rise(2)} className="mt-1.5 max-w-[400px] text-[13px] leading-relaxed text-ink-2">
        Everything you reach for, tucked into the top of your screen, with a small companion that keeps you company.
      </motion.p>
      <motion.div {...rise(3)} className="mt-4 flex flex-wrap justify-center gap-1.5">
        {features.map((f) => (
          <span key={f.label} className="flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11.5px] text-ink-2 ring-1 ring-white/[0.06]">
            <f.icon size={12} className="text-ink-3" />
            {f.label}
          </span>
        ))}
      </motion.div>
      <motion.div {...rise(4)} className="mt-6 flex items-center gap-2">
        <motion.button
          whileTap={{ scale: 0.96 }}
          onClick={takeTour}
          autoFocus
          className="flex h-9 items-center gap-2 rounded-full bg-ink px-5 text-[13px] font-semibold text-black transition-colors hover:bg-white"
        >
          <Play size={12} fill="currentColor" /> Show me around
        </motion.button>
        <button onClick={skipTour} className="h-9 rounded-full px-4 text-[13px] font-medium text-ink-3 transition-colors hover:bg-white/[0.07] hover:text-ink">
          Skip
        </button>
      </motion.div>
      <motion.p {...rise(5)} className="mt-3 text-[11px] text-ink-4">
        A two-minute, hands-on tour. Every lesson stays in Help → Learn.
      </motion.p>
    </div>
  );
}

function PetSetup() {
  const pet = usePet();
  const [name, setName] = useState(pet.name);
  const [touched, setTouched] = useState(!SUGGESTED.has(pet.name));
  const palette = paletteOf(pet.kind, pet.palette);
  const trimmed = name.trim();

  const pickKind = (kind: PetKind) => {
    if (kind === pet.kind) return;
    pet.set({ kind, palette: PALETTES[kind][0].id });
    play(SPECIES[kind].sound);
    if (!touched) setName(NAMES[kind][0]);
  };
  const shuffle = () => {
    const pool = NAMES[pet.kind].filter((n) => n !== name);
    setName(pool[Math.floor(Math.random() * pool.length)]);
    setTouched(false);
  };
  const done = () => {
    const final = trimmed || NAMES[pet.kind][0];
    usePet.getState().set({ name: final });
    useSettings.getState().set({ petEnabled: true });
    play("tick");
    setStage("notch");
  };

  return (
    <div className="flex h-full flex-col px-7 pt-6 pb-6">
      <motion.div {...rise(0)}>
        <h1 className="font-display text-[20px] font-semibold tracking-tight">Choose your companion</h1>
        <p className="mt-0.5 text-[12px] text-ink-3">It lives in the island, reacts to what you do and can roam your desktop. Change it any time in the Pet room.</p>
      </motion.div>

      <div className="mt-4 flex min-h-0 flex-1 gap-5">
        {/* the stage */}
        <motion.div {...rise(1)} className="relative flex w-[210px] shrink-0 flex-col items-center justify-end overflow-hidden rounded-[22px] pb-4" style={{ background: "radial-gradient(110% 80% at 50% 10%, color-mix(in oklab, var(--accent) 22%, #17171f) 0%, #111117 80%)", boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.06), inset 0 0 0 1px rgb(255 255 255 / 0.05)" }}>
          <div className="absolute bottom-[54px] h-3 w-28 rounded-[50%] bg-black/35" />
          <AnimatePresence mode="popLayout">
            <motion.div key={pet.kind} initial={{ scale: 0.6, opacity: 0, y: 12 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.7, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 24 }} className="relative h-[130px] w-[150px]">
              <PetSvg kind={pet.kind} pose="idle" palette={palette} accessory="none" />
            </motion.div>
          </AnimatePresence>
          <div className="mt-2 max-w-[180px] truncate font-display text-[17px] font-semibold">{trimmed || NAMES[pet.kind][0]}</div>
          <div className="text-[11px] text-ink-3">
            {palette.label ?? ""} {SPECIES[pet.kind].label.toLowerCase()}
          </div>
        </motion.div>

        {/* the choices */}
        <div className="flex min-w-0 flex-1 flex-col">
          <motion.div {...rise(2)} className="grid grid-cols-5 gap-1.5">
            {SPECIES_IDS.map((k) => {
              const on = pet.kind === k;
              return (
                <motion.button
                  key={k}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => pickKind(k)}
                  className={cx("flex flex-col items-center gap-1 rounded-2xl pt-2 pb-1.5 text-[11.5px] font-medium ring-1 transition-colors", on ? "bg-white/[0.1] text-ink ring-white/30" : "bg-white/[0.04] text-ink-3 ring-white/[0.06] hover:bg-white/[0.07] hover:text-ink-2")}
                >
                  <span className="h-[42px] w-[48px]">
                    <PetSvg kind={k} pose="idle" palette={paletteOf(k, on ? pet.palette : PALETTES[k][0].id)} accessory="none" still variant="head" />
                  </span>
                  {SPECIES[k].label}
                </motion.button>
              );
            })}
          </motion.div>

          <motion.div {...rise(3)} className="mt-4">
            <div className="mb-1.5 text-[11.5px] font-semibold text-ink-3">Colour</div>
            <div className="flex flex-wrap gap-2.5">
              {PALETTES[pet.kind].map((p) => (
                <motion.button
                  key={p.id}
                  whileHover={{ scale: 1.12 }}
                  whileTap={{ scale: 0.9 }}
                  title={p.label}
                  onClick={() => pet.set({ palette: p.id })}
                  className={cx("h-7 w-7 rounded-full ring-2 ring-offset-2 ring-offset-[#0b0b0f] transition", pet.palette === p.id ? "ring-white" : "ring-transparent")}
                  style={{ background: `linear-gradient(135deg, ${pet.kind === "panda" ? p.dark : p.body} 55%, ${pet.kind === "panda" ? p.body : p.belly} 55%)` }}
                />
              ))}
            </div>
          </motion.div>

          <motion.div {...rise(4)} className="mt-4">
            <div className="mb-1.5 text-[11.5px] font-semibold text-ink-3">Name</div>
            <div className="flex items-center gap-2">
              <input
                value={name}
                maxLength={16}
                onChange={(e) => (setName(e.target.value), setTouched(true))}
                onKeyDown={(e) => e.key === "Enter" && done()}
                placeholder={NAMES[pet.kind][0]}
                className="h-9 min-w-0 flex-1 rounded-xl bg-white/[0.06] px-3 text-[13px] font-medium text-ink ring-1 ring-white/[0.08] outline-none placeholder:text-ink-4 focus:ring-white/25"
              />
              <motion.button whileTap={{ scale: 0.9, rotate: 20 }} onClick={shuffle} title="Suggest a name" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-ink-2 ring-1 ring-white/[0.08] transition-colors hover:bg-white/[0.1] hover:text-ink">
                <Dices size={15} />
              </motion.button>
            </div>
          </motion.div>

          <motion.div {...rise(5)} className="mt-auto flex items-center justify-end gap-2">
            <motion.button whileTap={{ scale: 0.96 }} onClick={done} className="flex h-9 items-center gap-2 rounded-full bg-ink px-5 text-[13px] font-semibold text-black transition-colors hover:bg-white">
              Next <ArrowRight size={13} />
            </motion.button>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

// ───────────────────────── what the notch shows ─────────────────────────

type NotchKey = "showClock" | "livingNotch" | "showPetInPill" | "quickBarOn";
const NOTCH_PARTS: { key: NotchKey; icon: LucideIcon; label: string; sub: string }[] = [
  { key: "showClock", icon: Clock, label: "Clock", sub: "The time on the left" },
  { key: "livingNotch", icon: Eye, label: "Eyes", sub: "Follow your cursor, blink, react" },
  { key: "showPetInPill", icon: PawPrint, label: "Pet", sub: "Peeks out on the right" },
  { key: "quickBarOn", icon: MousePointerClick, label: "Quick bar", sub: "Buttons when you rest on it" },
];

function NotchSetup() {
  const s = useSettings();
  const name = usePet((p) => p.name) || "Tom";
  const w = idleWidth(s.showClock, s.showPetInPill && s.petEnabled);
  const quick = ((s.quickBar ?? DEFAULT_QUICK) as QuickId[]).slice(0, 7);
  return (
    <div className="flex h-full flex-col px-7 pt-6 pb-6">
      <motion.div {...rise(0)}>
        <h1 className="font-display text-[20px] font-semibold tracking-tight">Your notch</h1>
        <p className="mt-0.5 text-[12px] text-ink-3">This sits at the top of your screen while the island is closed. Keep what you like; you can change it later in Settings → Appearance.</p>
      </motion.div>

      {/* the live preview: the real closed notch, drawn with your choices */}
      <motion.div {...rise(1)} className="relative mt-4 flex h-[128px] shrink-0 justify-center overflow-hidden rounded-[22px]" style={{ background: "linear-gradient(180deg, #1d1d27 0%, #121218 100%)", boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.05)" }}>
        <span className="absolute top-2 left-3 text-[9.5px] font-medium tracking-wide text-ink-4 uppercase">Preview</span>
        <div className="relative flex flex-col items-center">
          <motion.div layout transition={{ type: "spring", stiffness: 420, damping: 32 }} className="pointer-events-none overflow-hidden rounded-b-[18px] bg-black shadow-[0_8px_30px_-8px_rgba(0,0,0,0.9)]" style={{ width: w, height: IDLE_H }}>
            <CollapsedContent activity={null} peek={false} />
          </motion.div>
          <AnimatePresence>
            {s.quickBarOn && (
              <motion.div key="qb" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="mt-2 flex flex-col items-center">
                <div className="flex gap-1">
                  {quick.map((id, i) => {
                    const q = QUICK[id];
                    if (!q) return null;
                    return (
                      <motion.span key={id} initial={{ opacity: 0, y: -14, scale: 0.6 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 520, damping: 24, delay: i * 0.03 }} className="grid h-8 w-8 place-items-center rounded-full bg-[#0b0b0f]" style={{ color: q.color, boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.09)" }}>
                        <q.icon size={14} strokeWidth={2.1} />
                      </motion.span>
                    );
                  })}
                </div>
                <span className="mt-1 text-[9.5px] text-ink-4">when you rest the cursor on it</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      <motion.div {...rise(2)} className="mt-3 grid grid-cols-2 gap-2">
        {NOTCH_PARTS.map((p) => {
          const on = p.key === "showPetInPill" ? s.showPetInPill && s.petEnabled : s[p.key];
          return (
            <motion.button
              key={p.key}
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                play("tick");
                s.set(p.key === "showPetInPill" && !on ? { showPetInPill: true, petEnabled: true } : { [p.key]: !on });
              }}
              className={cx("flex items-center gap-2.5 rounded-2xl p-2.5 text-left ring-1 transition-colors", on ? "bg-white/[0.08] ring-white/25" : "bg-white/[0.03] ring-white/[0.06] hover:bg-white/[0.05]")}
            >
              <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-xl transition-colors", on ? "bg-[var(--accent)]/25 text-[var(--accent-ink)]" : "bg-white/[0.05] text-ink-4")}>
                <p.icon size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cx("block text-[12.5px] font-semibold", on ? "text-ink" : "text-ink-3")}>{p.label}</span>
                <span className="block truncate text-[10.5px] text-ink-4">{p.sub}</span>
              </span>
              <span className={cx("grid h-5 w-5 shrink-0 place-items-center rounded-full transition-colors", on ? "bg-ink text-black" : "ring-1 ring-white/20")}>{on && <Check size={12} strokeWidth={3} />}</span>
            </motion.button>
          );
        })}
      </motion.div>

      <motion.div {...rise(3)} className="mt-auto flex items-center justify-between gap-2 pt-3">
        <button onClick={() => setStage("pet")} className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-ink-3 transition-colors hover:bg-white/[0.07] hover:text-ink">
          <ArrowLeft size={13} /> Back
        </button>
        <motion.button whileTap={{ scale: 0.96 }} onClick={() => finish(name)} className="flex h-9 items-center gap-2 rounded-full bg-ink px-5 text-[13px] font-semibold text-black transition-colors hover:bg-white">
          Meet {name} <ArrowRight size={13} />
        </motion.button>
      </motion.div>
    </div>
  );
}

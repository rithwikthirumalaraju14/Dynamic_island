import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { MODULE_LIST } from "../modules/registry";
import type { Activity } from "../modules/types";
import { Pet } from "../pet/Pet";
import { useActivities } from "../state/activities";
import { useSettings } from "../state/settings";
import { useIsland } from "../state/island";
import { usePet } from "../state/pet";
import { ChevronLeft, ChevronRight, ChevronUp, Coffee, PawPrint } from "lucide-react";
import { LivingEyes } from "./LivingEyes";
import { useLine } from "../state/clothesline";
import { KeyCap, useLocks } from "../state/locks";

export const IDLE_H = 34;

/**
 * The deck: every live card (each agent session, music, a timer, a reminder…), most important
 * first. Swiping on the closed pill steps through it; a few seconds after the last swipe it goes
 * back to the most important card. Brief pop-ups (Saved, volume, task done) still take over.
 */
interface DeckState {
  /** The card you swiped to, until `until`. */
  focus: string | null;
  until: number;
  dir: 1 | -1;
  /** When the last swipe happened (cards slide sideways right after one). */
  swipedAt: number;
}
const useDeck = create<DeckState>(() => ({ focus: null, until: 0, dir: 1, swipedAt: 0 }));
const FOCUS_MS = 10_000;
let deckKeys: string[] = [];
let expire: ReturnType<typeof setTimeout> | undefined;

/** Swipe to the next / previous card. Returns false when there's nothing to swipe to. */
export function stepDeck(d: 1 | -1) {
  if (deckKeys.length < 2) return false;
  const { focus, until } = useDeck.getState();
  const cur = focus && Date.now() < until && deckKeys.includes(focus) ? focus : deckKeys[0];
  const next = deckKeys[(deckKeys.indexOf(cur) + d + deckKeys.length) % deckKeys.length];
  useDeck.setState({ focus: next, until: Date.now() + FOCUS_MS, dir: d, swipedAt: Date.now() });
  clearTimeout(expire);
  expire = setTimeout(() => useDeck.setState({ focus: null, until: 0 }), FOCUS_MS);
  return true;
}

export type PillCard = Activity & { key: string; deckIndex?: number; deckSize?: number };

/** The card the closed pill shows now, with its place in the deck. */
export function useCurrentActivity(): PillCard | null {
  const disabledModules = useSettings((s) => s.disabledModules);
  const petEnabled = useSettings((s) => s.petEnabled);
  const disabled = petEnabled ? disabledModules : [...disabledModules, "pet"];
  // Hooks run for every module (fixed order) so enabling/disabling never changes hook count.
  const fromModules = MODULE_LIST.map((m) => ({ id: m.id, a: m.useActivity?.() ?? null }));
  const transients = useActivities((s) => s.transients);
  const { focus, until } = useDeck();

  const cards: PillCard[] = [];
  for (const { id, a } of fromModules) {
    if (!a || disabled.includes(id)) continue;
    (Array.isArray(a) ? a : [a]).forEach((c, i) => cards.push({ ...c, key: Array.isArray(a) ? `${id}:${c.key ?? i}` : id }));
  }
  cards.sort((x, y) => y.priority - x.priority); // stable: same priority keeps module order
  deckKeys = cards.map((c) => c.key);

  const focused = focus && Date.now() < until ? cards.find((c) => c.key === focus) : undefined;
  const current = focused ?? cards[0] ?? null;
  let best: PillCard | null = current ? { ...current, deckIndex: cards.indexOf(current), deckSize: cards.length } : null;
  for (const t of transients) {
    if (!best || t.priority >= best.priority) best = { ...t, key: t.id };
  }
  return best;
}

/** Where you are in the deck: a dot per card at the pill's right edge, the current one taller. */
/** Which live card is showing (swipe or Shift+scroll for the next): an accent capsule among faint dots. */
function DeckDots({ index, size }: { index: number; size: number }) {
  const n = Math.min(size, 5);
  const at = Math.min(index, n - 1);
  return (
    <div className="pointer-events-none absolute top-1/2 right-[9px] flex -translate-y-1/2 flex-col items-center gap-[3px]" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <motion.span
          key={i}
          initial={false}
          animate={i === at ? { height: 10, opacity: 1 } : { height: 4, opacity: 0.28 }}
          transition={{ type: "spring", stiffness: 520, damping: 34 }}
          className="w-[4px] rounded-full"
          style={
            i === at
              ? { background: "var(--accent)", boxShadow: "0 0 6px color-mix(in oklab, var(--accent) 70%, transparent)" }
              : { background: "rgb(255 255 255)" }
          }
        />
      ))}
    </div>
  );
}

function ClockText({ small = false }: { small?: boolean }) {
  const [now, setNow] = useState(new Date());
  const clock24 = useSettings((s) => s.home.clock24);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className={`tabular font-semibold text-ink/90 ${small ? "text-[11px]" : "text-[12.5px]"}`}>
      {now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: !clock24 }).replace(/\s?(AM|PM)$/i, "")}
    </span>
  );
}

export function idleWidth(showClock: boolean, showPet: boolean) {
  return showClock || showPet ? 196 : 150;
}

const slot = {
  initial: { opacity: 0, y: 5 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -5 },
  transition: { type: "spring", stiffness: 520, damping: 34 },
} as const;

/** ⌃ that slides in on hover: shrinks the island to a slim bar (hover the bar to restore). On the
 *  side deck it points at the screen's edge (‹ or ›) and slides in from above. */
function MinimizeButton({ side }: { side?: "left" | "right" }) {
  const Icon = side === "left" ? ChevronLeft : side === "right" ? ChevronRight : ChevronUp;
  const grow = side ? { initial: { opacity: 0, height: 0, marginBottom: 0 }, animate: { opacity: 1, height: 18, marginBottom: 6 }, exit: { opacity: 0, height: 0, marginBottom: 0 } } : { initial: { opacity: 0, width: 0, marginRight: 0 }, animate: { opacity: 1, width: 18, marginRight: 8 }, exit: { opacity: 0, width: 0, marginRight: 0 } };
  return (
    <motion.button
      key="min"
      {...grow}
      transition={{ type: "spring", stiffness: 520, damping: 34 }}
      whileHover={{ scale: 1.12 }}
      whileTap={{ scale: 0.85 }}
      title="Minimize  (Ctrl+Alt+M) — rest the cursor on the bar to bring it back"
      aria-label="Minimize island"
      // With expand-on-hover on, resting here must not open the island, or the arrow can't be clicked.
      onPointerEnter={() => useIsland.getState().set({ hoverPaused: true })}
      onPointerLeave={() => useIsland.getState().set({ hoverPaused: false })}
      onClick={(e) => {
        e.stopPropagation();
        useIsland.getState().set({ hoverArmed: false, hoverPaused: false });
        useSettings.getState().set({ minimized: true });
      }}
      className={`relative grid shrink-0 place-items-center overflow-visible rounded-full bg-white/10 text-ink-2 before:absolute before:-inset-2 before:content-[''] hover:bg-white/18 hover:text-ink ${side ? "w-[18px]" : "h-[18px]"}`}
    >
      <Icon size={12} strokeWidth={2.6} />
    </motion.button>
  );
}

const card = {
  enter: ({ x, dir }: { x: boolean; dir: number }) => (x ? { opacity: 0, x: 26 * dir } : { opacity: 0, y: 5 }),
  center: { opacity: 1, x: 0, y: 0 },
  exit: ({ x, dir }: { x: boolean; dir: number }) => (x ? { opacity: 0, x: -26 * dir } : { opacity: 0, y: -5 }),
};

export function CollapsedContent({ activity, peek }: { activity: PillCard | null; peek: boolean }) {
  const { dir, swipedAt } = useDeck();
  const custom = { x: Date.now() - swipedAt < 450, dir };
  const showClock = useSettings((s) => s.showClock);
  const showPetInPill = useSettings((s) => s.showPetInPill && s.petEnabled);
  const petOut = usePet((s) => s.out);
  const living = useSettings((s) => s.livingNotch);
  const cup = useSettings((s) => s.keepAwake && s.keepAwakeCup);
  const capsBadgeOn = useSettings((s) => s.capsBadge && s.lockKeysHud);
  const capsOn = useLocks((s) => s.caps) && capsBadgeOn;
  // While the Clothesline is down the pet sits out there, at the end of the line.
  const onLine = useLine((s) => s.open);
  return (
    <div className={`relative flex h-full w-full items-center gap-2.5 px-3 ${activity?.deckSize && activity.deckSize > 1 ? "pr-[24px]" : ""}`}>
      {activity?.deckSize && activity.deckSize > 1 ? <DeckDots index={activity.deckIndex ?? 0} size={activity.deckSize} /> : null}
      <AnimatePresence mode="popLayout" initial={false} custom={custom}>
        {activity ? (
          <motion.div
            key={activity.key}
            custom={custom}
            variants={card}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ type: "spring", stiffness: 520, damping: 36 }}
            className="flex h-full min-w-0 flex-1 items-center gap-2.5"
          >
            <AnimatePresence initial={false}>{peek && <MinimizeButton />}</AnimatePresence>
            {activity.left && <div className="flex shrink-0 items-center">{activity.left}</div>}
            <div className="flex min-w-0 flex-1 items-center justify-center overflow-hidden">{activity.center}</div>
            {activity.right && <div className="flex shrink-0 items-center">{activity.right}</div>}
          </motion.div>
        ) : (
          <motion.div key="idle" className="flex h-full flex-1 items-center justify-between" {...slot}>
            <div className="flex items-center">
              <AnimatePresence initial={false}>
                {peek && <MinimizeButton />}
              </AnimatePresence>
              {showClock && <ClockText />}
              <AnimatePresence>{capsOn && <CapsBadge />}</AnimatePresence>
              <AnimatePresence>{cup && <AwakeCup />}</AnimatePresence>
            </div>
            <AnimatePresence>{living && <LivingEyes />}</AnimatePresence>
            <AnimatePresence>
              {peek && !living && (
                <motion.span initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="text-[10.5px] font-medium text-ink-3">
                  click to open
                </motion.span>
              )}
            </AnimatePresence>
            <div className="-mb-1 flex h-full items-end">
              <AnimatePresence mode="popLayout" initial={false}>
                {showPetInPill && !petOut && !onLine ? (
                  <motion.div
                    key="pet"
                    initial={{ scale: 0.2, opacity: 0, y: 6 }}
                    animate={{ scale: 1, opacity: 1, y: 0, transition: { type: "spring", stiffness: 520, damping: 13, mass: 0.7 } }}
                    exit={{ scale: 1.4, opacity: 0, transition: { duration: 0.14, ease: "easeOut" } }}
                    style={{ originY: 0.7 }}
                  >
                    <Pet size={34} variant="head" interactive={false} showBubble={false} still dragOut />
                  </motion.div>
                ) : showPetInPill && petOut ? (
                  <motion.span key="paw" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="mr-1 mb-2.5 text-ink-3" title="Out exploring">
                    <PawPrint size={13} />
                  </motion.span>
                ) : null}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Keep awake is on: a small cup with a wisp of steam, next to the clock. */
function AwakeCup() {
  return (
    <motion.span
      title="Keep awake is on"
      className="relative ml-1.5 text-[#e8b98a] first:ml-0"
      initial={{ opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.4 }}
      transition={{ type: "spring", stiffness: 480, damping: 24 }}
    >
      <Coffee size={12} strokeWidth={2.2} />
      <motion.span
        className="absolute -top-[5px] left-[3px] h-[5px] w-[1.5px] rounded-full bg-[#e8b98a]/70"
        animate={{ opacity: [0, 0.8, 0], y: [1, -2.5] }}
        transition={{ duration: 2.2, repeat: Infinity, ease: "easeOut" }}
      />
    </motion.span>
  );
}

/** The side deck's closed tab (page px). */
export const SIDE = { w: 48, h: 156 };

/**
 * The side deck, closed: a slim vertical tab on the screen's edge. The clock (or the live card's
 * icon) on top, the living eyes in the middle, the pet at the bottom. Click to open the panel.
 */
export function SideContent({ activity, peek, side }: { activity: PillCard | null; peek: boolean; side: "left" | "right" }) {
  const showClock = useSettings((s) => s.showClock);
  const showPet = useSettings((s) => s.showPetInPill && s.petEnabled);
  const living = useSettings((s) => s.livingNotch);
  const cup = useSettings((s) => s.keepAwake && s.keepAwakeCup);
  const capsBadgeOn = useSettings((s) => s.capsBadge && s.lockKeysHud);
  const capsOn = useLocks((s) => s.caps) && capsBadgeOn;
  const petOut = usePet((s) => s.out);
  // While the Clothesline is out, the pet sits on its nail instead.
  const onLine = useLine((s) => s.open);
  return (
    <div className="flex h-full w-full flex-col items-center justify-between py-3">
      <div className="flex min-h-[22px] flex-col items-center gap-1">
        <AnimatePresence initial={false}>{peek && <MinimizeButton side={side} />}</AnimatePresence>
        <AnimatePresence mode="popLayout" initial={false}>
          {activity?.left ? (
            <motion.div key={activity.key} {...slot} className="flex items-center justify-center">
              {activity.left}
            </motion.div>
          ) : showClock ? (
            <motion.div key="clock" {...slot} className="flex flex-col items-center leading-none">
              <ClockText small />
            </motion.div>
          ) : null}
        </AnimatePresence>
        <AnimatePresence>{capsOn && <CapsBadge />}</AnimatePresence>
        <AnimatePresence>{cup && <AwakeCup />}</AnimatePresence>
      </div>
      <div className="relative h-[18px] w-[46px] scale-[0.82]">
        <AnimatePresence>{living && <LivingEyes />}</AnimatePresence>
      </div>
      <div className="flex h-[30px] items-end">
        {showPet && !petOut && !onLine ? <Pet size={34} variant="head" interactive={false} showBubble={false} still dragOut /> : showPet && petOut ? <PawPrint size={12} className="mb-1.5 text-ink-3" /> : null}
      </div>
    </div>
  );
}

/** Caps Lock is on: a tiny key cap with its light, next to the clock. */
function CapsBadge() {
  return (
    <motion.span
      title="Caps Lock is on"
      className="ml-1.5 first:ml-0"
      initial={{ opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.4 }}
      transition={{ type: "spring", stiffness: 480, damping: 24 }}
    >
      <KeyCap cap="A" on size={15} />
    </motion.span>
  );
}

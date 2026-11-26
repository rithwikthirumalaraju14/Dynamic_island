/**
 * Caps Lock, Num Lock and Scroll Lock on the notch: a quick card when one is switched (with the
 * key's light on or off), and a small "A" next to the clock for as long as Caps Lock stays on.
 */
import { motion } from "motion/react";
import { create } from "zustand";
import { api, on } from "../lib/bridge";
import { play } from "../lib/sound";
import { showActivity } from "./activities";
import { useSettings } from "./settings";

export interface Locks {
  caps: boolean;
  num: boolean;
  scroll: boolean;
}

export const useLocks = create<Locks>(() => ({ caps: false, num: false, scroll: false }));

const KEYS: { k: keyof Locks; name: string; cap: string }[] = [
  { k: "caps", name: "Caps Lock", cap: "A" },
  { k: "num", name: "Num Lock", cap: "1" },
  { k: "scroll", name: "Scroll Lock", cap: "⇣" },
];

/** A little key cap with its light. */
export function KeyCap({ cap, on: lit, size = 22 }: { cap: string; on: boolean; size?: number }) {
  return (
    <span className="relative grid shrink-0 place-items-center rounded-[6px] bg-gradient-to-b from-[#3a3a46] to-[#22222b] font-semibold text-white shadow-[inset_0_-2px_0_rgb(0_0_0/0.45),inset_0_1px_0_rgb(255_255_255/0.12)]" style={{ width: size, height: size, fontSize: size * 0.48 }}>
      {cap}
      <motion.span
        className="absolute top-[3px] right-[3px] h-[4px] w-[4px] rounded-full"
        initial={false}
        animate={{ backgroundColor: lit ? "#3fe0b0" : "#5a5a66", boxShadow: lit ? "0 0 6px #3fe0b0" : "0 0 0 transparent" }}
        transition={{ duration: 0.25 }}
      />
    </span>
  );
}

export function startLockKeys() {
  void api.lockKeys().then((l) => l && useLocks.setState(l));
  return on("keys://locks", (now) => {
    const before = useLocks.getState();
    useLocks.setState(now);
    if (!useSettings.getState().lockKeysHud) return;
    const changed = KEYS.find((x) => before[x.k] !== now[x.k]);
    if (!changed) return;
    const lit = now[changed.k];
    play("tick");
    showActivity({
      id: "locks",
      priority: 96,
      ttl: 1700,
      width: 230,
      left: (
        <motion.span initial={{ y: 3, scale: 0.9 }} animate={{ y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 600, damping: 18 }}>
          <KeyCap cap={changed.cap} on={lit} />
        </motion.span>
      ),
      center: (
        <span className="text-[12px] font-semibold text-ink">
          {changed.name} <span className={lit ? "text-[#3fe0b0]" : "text-ink-3"}>{lit ? "on" : "off"}</span>
        </span>
      ),
    });
  });
}

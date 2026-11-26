import { create } from "zustand";
import { api } from "../lib/bridge";
import { persist } from "../lib/persist";
import { useAlerts } from "./alerts";
import { useIsland } from "./island";

export type Reminder = "water" | "break" | "eyes";

interface ReminderPrefs { enabled: boolean; everyMin: number }

/** A reminder the user made: "Take meds" daily at 9:00, "Stand-up" weekdays at 10:30, "Check build" every 30 min. */
export interface CustomReminder {
  id: string;
  title: string;
  /** Key into CUSTOM_ICONS in the wellness module. */
  icon: string;
  color: string;
  schedule: { kind: "every"; everyMin: number } | { kind: "daily"; at: string; days: number[] };
  enabled: boolean;
  /** Last time it was done. */
  last: number;
  /** "Later" pushes it to this time. */
  snoozeUntil?: number;
}

interface WellnessState {
  water: ReminderPrefs & { goal: number };
  break: ReminderPrefs;
  eyes: ReminderPrefs;
  pauseInCalls: boolean;
  /** Last time each reminder was satisfied (or snoozed into the future). */
  last: Record<Reminder, number>;
  /** day (YYYY-MM-DD) → glasses */
  waterLog: Record<string, number>;
  breaksToday: { day: string; count: number };
  /** Reminder currently asking for attention. */
  due: Reminder | null;
  custom: CustomReminder[];
  /** Custom reminder currently asking for attention. */
  dueCustom: string | null;
  /** 20-20-20 countdown end (ms) while an eye break is running. */
  eyeBreakUntil: number;
  set: (patch: Partial<WellnessState>) => void;
}

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const useWellness = create<WellnessState>((set) => ({
  water: { enabled: true, everyMin: 60, goal: 8 },
  break: { enabled: true, everyMin: 50 },
  eyes: { enabled: true, everyMin: 20 },
  pauseInCalls: true,
  last: { water: Date.now(), break: Date.now(), eyes: Date.now() },
  waterLog: {},
  breaksToday: { day: dayKey(), count: 0 },
  due: null,
  custom: [],
  dueCustom: null,
  eyeBreakUntil: 0,
  set: (patch) => set(patch),
}));

export const glassesToday = (s: Pick<WellnessState, "waterLog">) => s.waterLog[dayKey()] ?? 0;

export function nextDue(s: WellnessState, r: Reminder) {
  return s.last[r] + s[r].everyMin * 60_000;
}

export function logWater(delta = 1) {
  const s = useWellness.getState();
  const k = dayKey();
  const v = Math.max(0, (s.waterLog[k] ?? 0) + delta);
  // Keep a rolling 30 days.
  const keys = Object.keys(s.waterLog).sort().slice(-29);
  const log: Record<string, number> = {};
  keys.forEach((d) => (log[d] = s.waterLog[d]));
  log[k] = v;
  s.set({ waterLog: log, last: { ...s.last, water: Date.now() }, due: s.due === "water" ? null : s.due });
}

export function takeBreak() {
  const s = useWellness.getState();
  const today = dayKey();
  const count = s.breaksToday.day === today ? s.breaksToday.count + 1 : 1;
  s.set({ breaksToday: { day: today, count }, last: { ...s.last, break: Date.now() }, due: s.due === "break" ? null : s.due });
}

export function startEyeBreak() {
  const s = useWellness.getState();
  s.set({ eyeBreakUntil: Date.now() + 20_000, last: { ...s.last, eyes: Date.now() }, due: s.due === "eyes" ? null : s.due });
}

export function snooze(r: Reminder, minutes = 10) {
  const s = useWellness.getState();
  // Pretend it was satisfied such that it comes due again in `minutes`.
  s.set({ last: { ...s.last, [r]: Date.now() - (s[r].everyMin - minutes) * 60_000 }, due: s.due === r ? null : s.due });
}

/** When a custom reminder should next ask for attention (ms), or null if it can't come due. */
export function customNext(c: CustomReminder, now = Date.now()): number | null {
  if (!c.enabled) return null;
  if (c.snoozeUntil) return c.snoozeUntil;
  if (c.schedule.kind === "every") return c.last + c.schedule.everyMin * 60_000;
  const { at, days } = c.schedule;
  if (!days.length) return null;
  const [h, m] = at.split(":").map(Number);
  // The first scheduled moment after it was last done, looking up to a week ahead.
  for (let i = 0; i <= 7; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() + i - 1);
    d.setHours(h, m, 0, 0);
    if (days.includes(d.getDay()) && d.getTime() > c.last) return d.getTime();
  }
  return null;
}

const patchCustom = (id: string, patch: Partial<CustomReminder>) => {
  const s = useWellness.getState();
  s.set({ custom: s.custom.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
};

export function addCustom(r: Omit<CustomReminder, "id" | "last" | "enabled">) {
  const s = useWellness.getState();
  s.set({ custom: [...s.custom, { ...r, id: crypto.randomUUID(), last: Date.now(), enabled: true }] });
}
export const updateCustom = patchCustom;
export function removeCustom(id: string) {
  const s = useWellness.getState();
  s.set({ custom: s.custom.filter((c) => c.id !== id), dueCustom: s.dueCustom === id ? null : s.dueCustom });
}
export function doneCustom(id: string) {
  patchCustom(id, { last: Date.now(), snoozeUntil: undefined });
  const s = useWellness.getState();
  if (s.dueCustom === id) s.set({ dueCustom: null });
}
export function snoozeCustom(id: string, minutes = 10) {
  patchCustom(id, { snoozeUntil: Date.now() + minutes * 60_000 });
  const s = useWellness.getState();
  if (s.dueCustom === id) s.set({ dueCustom: null });
}

/**
 * Checks reminders every 15s. Pauses during calls and fullscreen, and treats time away
 * from the keyboard (5+ min) as a break: everything resets when you come back.
 */
export function startWellnessLoop(onDue: (r: Reminder) => void, onEyeBreakDone: () => void, onCustomDue: (c: CustomReminder) => void = () => {}) {
  let away = false;
  const tick = async () => {
    const s = useWellness.getState();
    const now = Date.now();
    if (s.eyeBreakUntil && now >= s.eyeBreakUntil) {
      s.set({ eyeBreakUntil: 0 });
      onEyeBreakDone();
    }
    const idle = await api.idleSeconds();
    if (idle > 300) {
      away = true;
      return;
    }
    if (away) {
      away = false;
      s.set({ last: { water: s.last.water, break: now, eyes: now }, due: null });
      return;
    }
    if (s.due || s.dueCustom || s.eyeBreakUntil) return;
    if (useIsland.getState().fullscreenHidden) return;
    if (s.pauseInCalls && useAlerts.getState().call?.meeting) return;
    // Your own reminders first: they're usually at a specific time (meds, a meeting).
    for (const c of s.custom) {
      const at = customNext(c, now);
      if (at !== null && now >= at) {
        s.set({ dueCustom: c.id });
        onCustomDue(c);
        return;
      }
    }
    for (const r of ["eyes", "break", "water"] as Reminder[]) {
      if (s[r].enabled && now >= nextDue(s, r)) {
        s.set({ due: r });
        onDue(r);
        return;
      }
    }
  };
  const id = setInterval(() => void tick(), 15_000);
  const fast = setInterval(() => {
    const s = useWellness.getState();
    if (s.eyeBreakUntil && Date.now() >= s.eyeBreakUntil) void tick();
  }, 500);
  return () => {
    clearInterval(id);
    clearInterval(fast);
  };
}

export const hydrateWellness = () =>
  persist(useWellness, {
    key: "wellness",
    version: 2,
    migrations: { 1: (d) => ({ ...d, custom: [] }) },
    pick: (s) => ({ water: s.water, break: s.break, eyes: s.eyes, pauseInCalls: s.pauseInCalls, waterLog: s.waterLog, breaksToday: s.breaksToday, custom: s.custom }),
    apply: (d) => d,
  });

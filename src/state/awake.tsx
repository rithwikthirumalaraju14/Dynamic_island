/**
 * Keep awake: while it's on, Windows won't sleep (or turn the screen off, if you ask). It can stop
 * by itself after a while, or when the battery runs low and the laptop isn't plugged in.
 */
import { api } from "../lib/bridge";
import { showActivity } from "./activities";
import { useLive } from "./live";
import { useSettings } from "./settings";

/** Turn keep awake on (for the chosen time) or off. */
export function setKeepAwake(on: boolean) {
  const s = useSettings.getState();
  s.set({ keepAwake: on, keepAwakeUntil: on && s.keepAwakeFor ? Date.now() + s.keepAwakeFor * 60_000 : 0 });
}

function ended(why: string) {
  useSettings.getState().set({ keepAwake: false, keepAwakeUntil: 0 });
  showActivity({ id: "awake-ended", priority: 75, ttl: 3200, width: 290, center: <span className="text-[11.5px] text-ink-2">Keep awake is off · {why}</span> });
}

export function startKeepAwake() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const apply = () => {
    const s = useSettings.getState();
    clearTimeout(timer);
    if (s.keepAwake && s.keepAwakeUntil && s.keepAwakeUntil <= Date.now()) return ended("time's up");
    void api.setKeepAwake(s.keepAwake ? (s.keepAwakeScreen ? 2 : 1) : 0);
    if (s.keepAwake && s.keepAwakeUntil) timer = setTimeout(() => ended("time's up"), Math.min(s.keepAwakeUntil - Date.now(), 2 ** 31 - 1));
  };
  apply();
  const offSettings = useSettings.subscribe((s, p) => {
    if (s.keepAwake !== p.keepAwake || s.keepAwakeScreen !== p.keepAwakeScreen || s.keepAwakeUntil !== p.keepAwakeUntil) apply();
  });
  // Running on battery and it's getting low: let the laptop sleep again.
  const offBattery = useLive.subscribe((l) => {
    const s = useSettings.getState();
    const b = l.stats?.battery;
    if (s.keepAwake && s.keepAwakeLowBattery && b?.present && !b.plugged && b.percent <= s.keepAwakeLowBattery) ended(`battery at ${Math.round(b.percent)}%`);
  });
  return () => {
    clearTimeout(timer);
    offSettings();
    offBattery();
    void api.setKeepAwake(0);
  };
}

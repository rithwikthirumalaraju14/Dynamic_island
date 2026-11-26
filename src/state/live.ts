import { create } from "zustand";
import { api, on, type MediaState, type Stats } from "../lib/bridge";
import { bus } from "../lib/bus";

const HISTORY = 60;

interface LiveState {
  media: MediaState | null;
  volume: { level: number; muted: boolean };
  /** Screen brightness 0–100, or null when the screen doesn't expose it (most desktops). */
  brightness: number | null;
  stats: Stats | null;
  cpuHistory: number[];
  memHistory: number[];
  netHistory: { down: number; up: number }[];
}

export const useLive = create<LiveState>(() => ({
  media: null,
  volume: { level: 0.5, muted: false },
  brightness: null,
  stats: null,
  cpuHistory: [],
  memHistory: [],
  netHistory: [],
}));

const push = <T,>(arr: T[], v: T) => (arr.length >= HISTORY ? [...arr.slice(1), v] : [...arr, v]);

export function startLiveFeeds() {
  const offs = [
    on("media://update", (m) => {
      const prev = useLive.getState().media;
      if (m.playing && (!prev?.playing || prev.title !== m.title)) bus.emit("media:started", null);
      // YouTube's automatic artist channels are named "Artist - Topic": show just the artist.
      if (m.artist) m.artist = m.artist.replace(/\s+-\s+Topic$/i, "");
      useLive.setState({ media: m.active ? m : null });
    }),
    on("stats://update", (s) => {
      const prev = useLive.getState().stats;
      if (prev && s.battery.present) {
        if (s.battery.plugged && !prev.battery.plugged) bus.emit("battery:plugged", { percent: s.battery.percent });
        if (!s.battery.plugged && s.battery.percent <= 20 && (prev.battery.percent > 20 || prev.battery.plugged))
          bus.emit("battery:low", { percent: s.battery.percent });
      }
      useLive.setState((st) => ({
        stats: s,
        cpuHistory: push(st.cpuHistory, s.cpu),
        memHistory: push(st.memHistory, s.memTotal ? (s.memUsed / s.memTotal) * 100 : 0),
        netHistory: push(st.netHistory, { down: s.netDown, up: s.netUp }),
      }));
    }),
  ];
  void api.getVolume().then((volume) => useLive.setState({ volume }));
  void api.getBrightness().then((brightness) => useLive.setState({ brightness }));
  offs.push(
    on("brightness://changed", (brightness) => {
      if (Date.now() - lastLocalChange < 600) return;
      useLive.setState({ brightness });
    }),
  );
  // Changes made outside the island (volume keys, the Windows flyout). While you're scrolling
  // the volume yourself, our own value wins for a moment so the level doesn't jitter.
  offs.push(
    on("audio://volume", (volume) => {
      if (Date.now() - lastLocalChange < 600) return;
      useLive.setState({ volume });
    }),
  );
  return () => offs.forEach((f) => f());
}

/** Current playback position, extrapolated between backend samples. */
export function livePosition(m: MediaState, now = Date.now()) {
  const pos = m.playing ? m.positionMs + (now - m.sampledAt) : m.positionMs;
  return m.durationMs ? Math.min(pos, m.durationMs) : pos;
}

let volTimer: ReturnType<typeof setTimeout> | undefined;
let lastLocalChange = 0;
export function changeVolume(level: number) {
  lastLocalChange = Date.now();
  const v = Math.round(Math.min(1, Math.max(0, level)) * 100) / 100;
  useLive.setState({ volume: { level: v, muted: v === 0 } });
  clearTimeout(volTimer);
  volTimer = setTimeout(() => void api.setVolume(v), 16);
}

/** Change the screen brightness (from Ctrl+scroll on the pill). */
export function changeBrightness(level: number) {
  const v = Math.min(100, Math.max(0, Math.round(level)));
  lastLocalChange = Date.now();
  useLive.setState({ brightness: v });
  void api.setBrightness(v);
}

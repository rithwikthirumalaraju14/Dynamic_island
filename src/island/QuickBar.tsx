/**
 * The quick bar: rest the cursor on the closed island and a row of round buttons slides out under
 * it, so the everyday things are one click away instead of a tab and a sub-tab deep. Which buttons
 * show (and their order) is in Settings → General.
 */
import { mediaAction, ownMedia, useMusic } from "../state/music";
import { sharpArt } from "../music/sources/ytm";
import { AnimatePresence, motion } from "motion/react";
import { Calculator, ClipboardList, Coffee, Hammer, Images, ListPlus, Lock, Mic, MicOff, Monitor, Music2, NotebookPen, Pause, Pipette, Play, Scissors, SkipBack, SkipForward, Smartphone, Smile, Timer, Video, Volume2, VolumeX, type LucideIcon } from "lucide-react";
import { create } from "zustand";
import { occurrencesBetween, useCalendar } from "../state/calendar";
import { useEffect, useState } from "react";
import { api } from "../lib/bridge";
import { lookAt } from "./LivingEyes";
import { react } from "../state/pet";
import { useLive } from "../state/live";
import { setKeepAwake } from "../state/awake";
import { toggleClipLine } from "../state/clipline";
import { toggleLine } from "../state/clothesline";
import { pickColor } from "../state/colors";
import { useIsland } from "../state/island";
import { useSettings } from "../state/settings";
import { useTimer } from "../state/timer";
import { showActivity } from "../state/activities";

export type QuickId = "shots" | "clips" | "color" | "phone" | "awake" | "timer" | "todo" | "media" | "tools" | "snip" | "mic" | "sound" | "meet" | "note" | "lock" | "desktop" | "emoji" | "calc";

/** The microphone's state, for the Mic button's ring (read when the bar opens, and after a toggle). */
const useMic = create<{ muted: boolean }>(() => ({ muted: false }));
/** The little Now playing card under the bar is open. */
const usePlayer = create<{ open: boolean }>(() => ({ open: false }));

const say = (text: string) => showActivity({ id: "quick", priority: 82, ttl: 2000, width: 260, center: <span className="text-[11.5px] text-ink-2">{text}</span> });

/** The next meeting with a link, from now until 15 minutes in (or one running now). */
function nextMeeting() {
  const now = Date.now();
  return occurrencesBetween(useCalendar.getState().events, now - 60 * 60_000, now + 15 * 60_000).find((o) => o.event.link && Math.max(o.end, o.start + 30 * 60_000) > now);
}

export const QUICK: Record<QuickId, { label: string; icon: LucideIcon; color: string; run: () => void }> = {
  shots: {
    label: "Screenshots",
    icon: Images,
    color: "#5ac8fa",
    run: () => void (toggleLine(9000) || empty("No screenshots yet · Win+Shift+S takes one")),
  },
  clips: {
    label: "Copied",
    icon: ClipboardList,
    color: "#b18cff",
    run: () => void (toggleClipLine(9000) || empty("Nothing copied yet")),
  },
  color: { label: "Colour", icon: Pipette, color: "#ff8fb8", run: () => pickColor() },
  phone: { label: "Phone", icon: Smartphone, color: "#3fe0b0", run: () => useIsland.getState().expand("workshop", "phone", true) },
  awake: {
    label: "Awake",
    icon: Coffee,
    color: "#e8b98a",
    run: () => {
      const on = !useSettings.getState().keepAwake;
      setKeepAwake(on);
      showActivity({ id: "awake", priority: 80, ttl: 2000, width: 240, center: <span className="text-[11.5px] text-ink-2">Keep awake {on ? "on" : "off"}</span> });
    },
  },
  timer: {
    label: "Focus",
    icon: Timer,
    color: "#ffc24a",
    run: () => {
      const t = useTimer.getState();
      if (t.running) return useIsland.getState().expand("timer", null, true);
      t.start(t.focusMin, "Focus", "focus");
    },
  },
  todo: { label: "New task", icon: ListPlus, color: "#7ee08f", run: () => useIsland.getState().expand("todos", "new", true) },
  media: {
    label: "Now playing",
    icon: Music2,
    color: "#ff9f6b",
    run: () => {
      // Nothing playing: the card still opens, with a Play button (it presses the media key, so
      // it can wake up the player you used last).
      usePlayer.setState((s) => ({ open: !s.open }));
    },
  },
  tools: { label: "Tools", icon: Hammer, color: "#c9c9d6", run: () => useIsland.getState().expand("workshop", "files", true) },
  snip: { label: "Snip", icon: Scissors, color: "#5ac8fa", run: () => void api.quickAction("snip") },
  mic: {
    label: "Mute mic",
    icon: Mic,
    color: "#ff6b6b",
    run: () =>
      void api
        .toggleMic()
        .then((muted) => {
          useMic.setState({ muted });
          say(muted ? "Microphone muted" : "Microphone on");
        })
        .catch(() => say("No microphone found")),
  },
  sound: {
    label: "Mute sound",
    icon: Volume2,
    color: "#9aa6ff",
    run: () => {
      const muted = !useLive.getState().volume.muted;
      void api.setMute(muted);
      say(muted ? "Sound muted" : "Sound on");
    },
  },
  meet: {
    label: "Join meeting",
    icon: Video,
    color: "#3fe0b0",
    run: () => {
      const m = nextMeeting();
      if (m?.event.link) return void api.openUrl(m.event.link);
      say("No meeting with a link in the next 15 minutes");
    },
  },
  note: { label: "Note", icon: NotebookPen, color: "#ffd479", run: () => useIsland.getState().expand("docs", "new", true) },
  lock: { label: "Lock PC", icon: Lock, color: "#c9c9d6", run: () => void api.quickAction("lock") },
  desktop: { label: "Desktop", icon: Monitor, color: "#c9c9d6", run: () => void api.quickAction("desktop") },
  emoji: { label: "Emoji", icon: Smile, color: "#ffc24a", run: () => void api.quickAction("emoji") },
  calc: { label: "Calculator", icon: Calculator, color: "#c9c9d6", run: () => void api.quickAction("calc") },
};

/** Every button there is, for Settings (the bar shows the ones you picked, in your order). */
export const ALL_QUICK: QuickId[] = ["shots", "snip", "clips", "color", "mic", "sound", "media", "meet", "timer", "awake", "todo", "note", "phone", "tools", "desktop", "lock", "emoji", "calc"];

/** For a new install: the things people reach for most in a day. */
export const DEFAULT_QUICK: QuickId[] = ["shots", "clips", "mic", "media", "color", "timer", "awake"];

function empty(text: string) {
  showActivity({ id: "quick-empty", priority: 80, ttl: 2400, width: 300, center: <span className="text-[11.5px] text-ink-2">{text}</span> });
  return true;
}

export function QuickBar() {
  const ids = useSettings((s) => (s.quickBar ?? DEFAULT_QUICK) as QuickId[]);
  const awake = useSettings((s) => s.keepAwake);
  const timing = useTimer((s) => s.running);
  const playing = useLive((s) => !!s.media?.playing);
  const soundOff = useLive((s) => s.volume.muted);
  const micOff = useMic((s) => s.muted);
  const active = (id: QuickId) => (id === "awake" && awake) || (id === "timer" && timing) || (id === "media" && playing) || (id === "mic" && micOff) || (id === "sound" && soundOff);
  // The pet perks up when the bar comes out; the eyes go back to the cursor when it goes.
  useEffect(() => {
    if (ids.includes("mic")) void api.micMuted().then((muted) => useMic.setState({ muted }));
    if (useSettings.getState().petEnabled) react("curious", 1400);
    return () => {
      lookAt(null);
      usePlayer.setState({ open: false });
    };
  }, []);
  const playerOpen = usePlayer((s) => s.open);
  const art = useLive((s) => s.media?.artwork ?? null);
  const mid = (ids.length - 1) / 2;
  return (
    <motion.div
      data-hit-extra
      className="absolute top-full left-1/2 flex -translate-x-1/2 gap-1 pt-2 pb-5"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
      transition={{ type: "spring", stiffness: 520, damping: 32 }}
      onClick={(e) => e.stopPropagation()}
    >
      {ids.map((id, i) => {
        const q = QUICK[id];
        if (!q) return null;
        const on = active(id);
        return (
          <motion.button
            key={id}
            // No title: the name already shows under the icon (a title would add a second tooltip).
            aria-label={q.label}
            onClick={() => q.run()}
            onPointerEnter={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              lookAt([r.left + r.width / 2, r.top + 18]);
            }}
            onPointerLeave={() => lookAt(null)}
            // They pour out of the notch, the middle ones first.
            initial={{ opacity: 0, y: -26, scale: 0.5 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 520, damping: 24, delay: Math.abs(i - mid) * 0.035 }}
            whileHover={{ y: -2, scale: 1.08 }}
            whileTap={{ scale: 0.9 }}
            className="group relative flex w-10 flex-col items-center"
          >
            <span
              className="grid h-9 w-9 place-items-center rounded-full bg-[#0b0b0f]/95 transition-colors group-hover:bg-[#16161d]"
              // A quiet edge normally; a coloured ring when it's on (keep awake, a running timer).
              style={{ color: q.color, boxShadow: `${on ? `0 0 0 1.5px ${q.color}` : "inset 0 0 0 1px rgb(255 255 255 / 0.09)"}, 0 8px 20px -8px rgba(0,0,0,0.8)` }}
            >
              {id === "media" && art ? (
                <span className="relative block h-full w-full overflow-hidden rounded-full">
                  <motion.img src={art} alt="" className="h-full w-full object-cover" animate={playing ? { rotate: 360 } : { rotate: 0 }} transition={playing ? { duration: 9, repeat: Infinity, ease: "linear" } : { duration: 0.4 }} />
                  <span className="absolute inset-0 rounded-full ring-1 ring-inset ring-white/15" />
                </span>
              ) : id === "mic" && micOff ? <MicOff size={16} strokeWidth={2.1} /> : id === "sound" && soundOff ? <VolumeX size={16} strokeWidth={2.1} /> : <q.icon size={16} strokeWidth={2.1} />}
            </span>
            <span className="pointer-events-none absolute top-full mt-1 rounded-full bg-[#0b0b0f]/90 px-1.5 text-[9.5px] font-medium whitespace-nowrap text-ink-2 opacity-0 transition-opacity group-hover:opacity-100">{q.label}</span>
          </motion.button>
        );
      })}
      <AnimatePresence>{playerOpen && <MiniPlayer key="player" />}</AnimatePresence>
    </motion.div>
  );
}

const fmt = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Now playing, under the quick bar: artwork, the song, and the buttons that matter. */
function MiniPlayer() {
  const m = useLive((s) => s.media);
  // Nothing else playing: the song Discover can pick up again.
  const later = useMusic((s) => (s.current ?? s.last?.current) || null);
  // Just appeared below the bar: the click-through area has to grow to include it.
  useEffect(() => {
    window.dispatchEvent(new Event("island:rect"));
    return () => void window.dispatchEvent(new Event("island:rect"));
  }, []);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!m?.playing) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [m?.playing]);
  const pos = m ? Math.min(m.durationMs || Infinity, m.positionMs + (m.playing ? Date.now() - m.sampledAt : 0)) : 0;
  const pct = m && m.durationMs > 0 ? Math.min(100, (pos / m.durationMs) * 100) : 0;
  const btn = "grid place-items-center rounded-full text-ink-2 transition-colors hover:bg-white/10 hover:text-ink disabled:opacity-30";
  return (
    <motion.div
      data-hit-extra
      className="absolute top-full left-1/2 mt-1 w-[300px] -translate-x-1/2 rounded-2xl bg-[#0b0b0f]/97 p-2.5 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)] ring-1 ring-white/10"
      initial={{ opacity: 0, y: -8, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.97, transition: { duration: 0.12 } }}
      transition={{ type: "spring", stiffness: 520, damping: 32 }}
    >
      <div className="flex items-center gap-2.5">
        <button
          title="Open Now playing"
          onClick={() => useIsland.getState().expand(!m && later ? "discover" : "media", null, true)}
          className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/[0.06] text-[#ff9f6b]"
        >
          {m?.artwork || later?.art ? <img src={m?.artwork || sharpArt(later?.art, false)} alt="" className="h-full w-full object-cover" /> : <Music2 size={20} />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-semibold text-ink">{m?.title || later?.title || "Nothing playing"}</div>
          <div className="truncate text-[11px] text-ink-3">{m ? m.artist || "\u00a0" : later ? "Discover · press play to resume" : "Press play to resume"}</div>
        </div>
        <div className="flex shrink-0 items-center">
          <button title="Previous" disabled={!!m && !(m.canPrev || ownMedia(m.appId))} onClick={() => void mediaAction("prev")} className={`${btn} h-8 w-8`}>
            <SkipBack size={15} fill="currentColor" />
          </button>
          <button title={m?.playing ? "Pause" : "Play"} onClick={() => void mediaAction("toggle").catch(() => say("Couldn't reach the player"))} className="grid h-9 w-9 place-items-center rounded-full bg-ink text-black transition-transform hover:scale-105 active:scale-95">
            {m?.playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" className="ml-0.5" />}
          </button>
          <button title="Next" disabled={!!m && !(m.canNext || ownMedia(m.appId))} onClick={() => void mediaAction("next")} className={`${btn} h-8 w-8`}>
            <SkipForward size={15} fill="currentColor" />
          </button>
        </div>
      </div>
      {m && m.durationMs > 0 && (
        <div className="mt-2 flex items-center gap-2 text-[9.5px] text-ink-4 tabular">
          <span>{fmt(pos)}</span>
          <span className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/10">
            <span className="block h-full rounded-full bg-[#ff9f6b]" style={{ width: `${pct}%`, transition: "width 1s linear" }} />
          </span>
          <span>{fmt(m.durationMs)}</span>
        </div>
      )}
    </motion.div>
  );
}

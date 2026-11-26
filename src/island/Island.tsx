import { likeWhatsPlaying, mediaAction } from "../state/music";
import { AnimatePresence, motion } from "motion/react";
import { Home as HomeIcon, Volume1, Volume2, VolumeX, Sun, SunDim } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, emitLocal, isTauri, on, type DragPayload, type WorkshopProbe } from "../lib/bridge";
import { isEditableTarget } from "../lib/util";
import { showActivity } from "../state/activities";
import { useIsland } from "../state/island";
import { changeVolume, useLive, changeBrightness } from "../state/live";
import { MOTION_FACTOR, NOTCH_SCALE, SLIM_SCALE, useSettings } from "../state/settings";
import { useStash } from "../state/stash";
import { ALL, useWorkspaces } from "../state/workspaces";
import { play } from "../lib/sound";
import { togglePetOut } from "../state/buddy";
import { usePet } from "../state/pet";
import { togglePrompter, usePrompter } from "../state/teleprompter";
import { toast } from "../state/toast";
import { CollapsedContent, IDLE_H, idleWidth, SIDE, SideContent, stepDeck, useCurrentActivity } from "./Collapsed";
import { Clothesline } from "./Clothesline";
import { closeLine, setLineHovered, toggleLine, useLine } from "../state/clothesline";
import { closeClipLine, setClipLineHovered, toggleClipLine, useClipLine } from "../state/clipline";
import { ClipLine } from "./ClipLine";
import { QuickBar } from "./QuickBar";
import { pickColor } from "../state/colors";
import { setKeepAwake } from "../state/awake";
import { ExpandedContent, useEnabledTabs } from "./Expanded";
import { WorkshopFan } from "./WorkshopFan";
import { FAN, addPicked, closeFan, fanPointer, fanTarget, openFan, useWorkshop, workshopFits } from "../state/workshop";
import { startJob } from "../modules/workshop";
import { PANEL, groupOf } from "../modules/groups";

async function handleDrop(p: DragPayload) {
  const stash = useStash.getState();
  const urlLike = (t: string) => /^(https?:\/\/|www\.)\S+$/i.test(t.trim());
  if (p.kind === "files" && p.files.length) {
    const n = await stash.addFiles(p.files);
    toast(n ? `Saved ${n} file${n > 1 ? "s" : ""} to Library` : "Already in your Library");
  } else if (p.kind === "link" && p.url) {
    stash.addLink(p.url);
    toast("Link saved");
  } else if (p.text) {
    if (urlLike(p.text)) {
      stash.addLink(p.text.trim());
      toast("Link saved");
    } else {
      const firstLine = p.text.trim().split("\n")[0].slice(0, 60);
      stash.addNote(p.text, firstLine.length < p.text.trim().length ? firstLine : "");
      toast("Saved as a doc");
    }
  } else {
    return;
  }
  play("success");
}

/** Opening: a soft spring with a hint of overshoot, like the iPhone island. */
/**
 * Opening, and resizing between tabs: a duration-based spring with just a hint of bounce,
 * so every open feels the same length and settles without wobble.
 */
const EXPAND = { type: "spring", visualDuration: 0.42, bounce: 0.14 } as const;
/** Switching tabs while open (only the height changes): quicker, no bounce. */
const RESIZE = { type: "spring", visualDuration: 0.32, bounce: 0.04 } as const;
/** Closing: quick and decisive — content fades first, then the shape tucks away. */
const COLLAPSE = { type: "tween", duration: 0.34, ease: [0.32, 0.72, 0, 1] } as const;
/** Hover peeks, activities resizing the pill. */
/** The teleprompter's reading strip: wide and short, right under the camera. */
const PROMPTER_SIZE = { w: 720, h: 230 };
const BOOT_AT = Date.now();

/** How long a notification shows while the island is minimized. */
const NOTIFY_PEEK_MS = 6000;
const HOVER = { type: "spring", visualDuration: 0.28, bounce: 0.18 } as const;
/** Settings → Animation speed: stretches (or tightens) a transition. */
function paced<T extends { visualDuration?: number; duration?: number; delay?: number }>(t: T, f: number): T {
  if (f === 1) return t;
  return { ...t, ...(t.visualDuration != null ? { visualDuration: t.visualDuration * f } : {}), ...(t.duration != null ? { duration: t.duration * f } : {}), ...(t.delay != null ? { delay: t.delay * f } : {}) };
}

/** The Workshop fan unfolding from the notch: fast, with a little give. */
const FAN_OPEN = { type: "spring", visualDuration: 0.34, bounce: 0.2 } as const;
const PILL_TOP = 8;

function VolumeHud({ level, muted }: { level: number; muted: boolean }) {
  const Icon = muted || level === 0 ? VolumeX : level < 0.5 ? Volume1 : Volume2;
  return (
    <div className="flex w-full items-center gap-2.5">
      <Icon size={15} className="shrink-0 text-ink" />
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
        <motion.div className="h-full rounded-full bg-white" animate={{ width: `${(muted ? 0 : level) * 100}%` }} transition={{ type: "spring", stiffness: 600, damping: 40 }} />
      </div>
      <span className="tabular w-6 text-right text-[11px] font-semibold text-ink-2">{Math.round((muted ? 0 : level) * 100)}</span>
    </div>
  );
}

function BrightnessHud({ level }: { level: number }) {
  const Icon = level < 40 ? SunDim : Sun;
  return (
    <div className="flex w-full items-center gap-2.5">
      <Icon size={15} className="shrink-0 text-[#ffd24a]" />
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
        <motion.div className="h-full rounded-full bg-[#ffd24a]" animate={{ width: `${level}%` }} transition={{ type: "spring", stiffness: 600, damping: 40 }} />
      </div>
      <span className="tabular w-6 text-right text-[11px] font-semibold text-ink-2">{level}</span>
    </div>
  );
}

function HomeZone({ vertical = false }: { vertical?: boolean }) {
  const name = usePet((s) => s.name);
  // The side deck: stacked, in the wider tab it grows into while the pet is near.
  if (vertical)
    return (
      <motion.div key="home-zone" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.16 }} className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-3 text-center">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-black">
          <HomeIcon size={14} strokeWidth={2.4} />
        </span>
        <span className="text-[12px] leading-snug font-semibold text-ink">Drop to bring {name} home</span>
        <motion.span className="h-8 w-8 rounded-full border-2 border-dashed border-[var(--accent)]" animate={{ rotate: 360 }} transition={{ duration: 3, repeat: Infinity, ease: "linear" }} />
      </motion.div>
    );
  return (
    <motion.div
      key="home-zone"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.16 }}
      className="absolute inset-0 flex items-center gap-2.5 px-3.5"
    >
      <span className="grid h-6 w-6 place-items-center rounded-full bg-ink text-black">
        <HomeIcon size={13} strokeWidth={2.4} />
      </span>
      <span className="flex-1 text-[12px] font-semibold text-ink">Drop to bring {name} home</span>
      <motion.span
        className="h-7 w-7 rounded-full border-2 border-dashed border-[var(--accent)]"
        animate={{ rotate: 360 }}
        transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
      />
    </motion.div>
  );
}

let memoryLow = false;

export function Island() {
  const island = useIsland();
  const { mode, hovered, sticky, fullscreenHidden, dragging, active, holds, petNear, hoverArmed, hoverPaused } = island;
  // What opened it last: a mouse, a pen or a finger.
  const lastPointer = useRef("mouse");
  const settings = useSettings();
  const activity = useCurrentActivity();
  const enabled = useEnabledTabs();
  const ref = useRef<HTMLDivElement>(null);
  const playing = useLive((s) => !!s.media?.playing);

  const expanded = mode === "expanded";

  // Closed and untouched for 20 s: let WebView2 trim its memory. Back to normal on the first hover.
  const resting = mode === "idle" && !hovered && !dragging;
  useEffect(() => {
    if (!resting) return;
    const t = setTimeout(() => {
      memoryLow = true;
      void api.setMemoryLow(true);
    }, 20_000);
    return () => {
      clearTimeout(t);
      if (memoryLow) {
        memoryLow = false;
        void api.setMemoryLow(false);
      }
    };
  }, [resting]);
  const peek = mode === "peek";
  const notch = settings.islandStyle === "notch";
  // The side deck: the island lives on the left or right edge instead of the top.
  const side = settings.placement === "left" || settings.placement === "right" ? settings.placement : null;
  // Dropped on the other side of the screen: fade out where it was dropped, swap sides, slide in
  // from the new edge. (Same side: the window simply glides to the edge.)
  const [sideSwap, setSideSwap] = useState<"out" | "in" | null>(null);
  useEffect(
    () =>
      on("island://side-dropped", ({ placement, pos, switched }) => {
        setDraggingSide(false);
        if (!switched) return useSettings.getState().set({ placement, sidePos: pos });
        setSideSwap("out");
        setTimeout(() => {
          useSettings.getState().set({ placement, sidePos: pos });
          setTimeout(() => setSideSwap("in"), 140);
          setTimeout(() => setSideSwap(null), 600);
        }, 110);
      }),
    [],
  );
  // Side deck: the tab's offset from the window's middle (the native side keeps the window on
  // screen and tells us where the tab goes), and dragging it up or down the edge.
  const [sideShift, setSideShift] = useState(0);
  useEffect(() => {
    void api.sideShift().then((v) => setSideShift(v ?? 0));
    return on("island://side-shift", setSideShift);
  }, []);
  const sideDrag = useRef<{ x: number; y: number; moved: boolean; pending: number; busy: boolean; pos: number } | null>(null);
  const justDragged = useRef(false);
  // While dragging the tab follows the mouse exactly (no spring); it settles softly after.
  const [draggingSide, setDraggingSide] = useState(false);
  const sendDrag = () => {
    const d = sideDrag.current;
    if (!d || d.busy || !d.pending) return;
    const dy = d.pending;
    d.pending = 0;
    d.busy = true;
    if (!isTauri) {
      // The website demo: no window to move, so slide the tab within the page.
      setSideShift((v) => Math.max(-150, Math.min(150, v + dy)));
      d.busy = false;
      return;
    }
    void api.sideDrag(dy).then((spot) => {
      d.pos = spot.pos;
      d.busy = false;
      setSideShift(spot.shift);
      sendDrag();
    });
  };
  const prompting = usePrompter((p) => p.phase !== "idle");
  // Every view opens at one size, so switching tabs never makes the island jump.
  const target = prompting ? PROMPTER_SIZE : PANEL;

  // The collapsed island lives in a small window. On expand we grow the window *first* and
  // only then animate into it, so the first frames never get clipped.
  const [winBig, setWinBig] = useState(() => window.innerWidth > 600);
  useEffect(() => {
    const onResize = () => setWinBig(window.innerWidth > 600);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const open = expanded && winBig;

  // Track the motion phase so each direction gets its own feel, and heavy work waits:
  // the panel mounts just after the island starts growing; big shadows only once settled.
  const [phase, setPhase] = useState<"idle" | "opening" | "open" | "closing">("idle");
  const [showContent, setShowContent] = useState(false);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) setPhase("opening");
    else if (wasOpen.current) setPhase("closing");
    wasOpen.current = open;
  }, [open]);
  useEffect(() => {
    if (!open) return setShowContent(false);
    // Next frame, not later: the content grows in with the panel instead of an empty box first.
    const f = requestAnimationFrame(() => setShowContent(true));
    return () => cancelAnimationFrame(f);
  }, [open]);

  // Minimized (via the button on the pill): a slim bar so whatever is underneath stays usable.
  // Resting the cursor on the bar brings the normal island back.
  const urgent = (activity?.priority ?? 0) >= 95;
  // While minimized, a new notification (anything at transient priority) brings the normal pill
  // back for a few seconds, then it slips back to the slim bar by itself. Minimized stays on.
  const [notifyUntil, setNotifyUntil] = useState(0);
  const lastActivity = useRef<string | null>(null);
  useEffect(() => {
    const key = activity && activity.priority >= 60 ? activity.key : null;
    if (key && key !== lastActivity.current && settings.minimized) setNotifyUntil(Date.now() + NOTIFY_PEEK_MS);
    lastActivity.current = key;
  }, [activity?.key, activity?.priority, settings.minimized]);
  useEffect(() => {
    if (!notifyUntil) return;
    const t = setTimeout(() => setNotifyUntil(0), Math.max(0, notifyUntil - Date.now()));
    return () => clearTimeout(t);
  }, [notifyUntil]);
  const notifying = notifyUntil > Date.now();
  const slim = settings.minimized && !expanded && !dragging && !petNear && !urgent && !notifying;
  const slimHover = slim && hovered && hoverArmed;
  useEffect(() => {
    if (!slimHover) return;
    const t = setTimeout(() => useSettings.getState().set({ minimized: false }), 260);
    return () => clearTimeout(t);
  }, [slimHover]);


  const baseW = activity?.width ?? idleWidth(settings.showClock, settings.showPetInPill && settings.petEnabled);
  // Files dragged over the island: it fans out into the Workshop (see WorkshopFan).
  const fanOpen = useWorkshop((s) => !!s.fan);
  const lineOpen = useLine((s) => s.open);
  const clipOpen = useClipLine((s) => s.open);
  let width: number;
  let height: number;
  if (fanOpen) [width, height] = [FAN.w, FAN.h];
  else if (open) [width, height] = [target.w, target.h];
  else if (slim) {
    // Settings → Appearance → Minimized bar: thinner/shorter or thicker/longer.
    const bar = SLIM_SCALE[settings.slimSize ?? "medium"] ?? SLIM_SCALE.medium;
    [width, height] = [Math.round(Math.max(110, baseW * 0.7 * bar.w)) + (slimHover ? 24 : 0), slimHover ? bar.h + 6 : bar.h];
  }
  else if (petNear) [width, height] = [baseW + 64, IDLE_H + 10];
  else [width, height] = [baseW + (peek ? 18 : 0), IDLE_H + (peek ? 4 : 0)];
  // On the side deck the closed island is a slim vertical tab on the edge.
  if (side && !open && !fanOpen) {
    if (slim) [width, height] = [slimHover ? 10 : 6, slimHover ? 110 : 96];
    else if (petNear) [width, height] = [128, SIDE.h + 24];
    else [width, height] = [SIDE.w + (peek ? 4 : 0), SIDE.h + (peek ? 12 : 0)];
  }
  const radius = fanOpen ? 118 : open ? 30 : slim ? Math.min(6, (side ? width : height) / 2) : (side ? width : height) / 2;
  // Corners against the screen's edge stay square in the notch style (it grows out of the edge).
  const edge = notch && !fanOpen;
  const corners = side === "left"
    ? { tl: edge ? 0 : radius, bl: edge ? 0 : radius, tr: radius, br: radius }
    : side === "right"
      ? { tl: radius, bl: radius, tr: edge ? 0 : radius, br: edge ? 0 : radius }
      : { tl: notch ? 0 : fanOpen ? 30 : radius, tr: notch ? 0 : fanOpen ? 30 : radius, bl: radius, br: radius };
  // Settings → Appearance → Notch size: the closed notch (and everything in it) drawn smaller or
  // bigger, from its top edge. Open, it's always the panel's own size.
  const pillScale = open || slim || fanOpen ? 1 : (NOTCH_SCALE[settings.notchSize ?? "medium"] ?? 1);
  const top = notch ? 0 : slim ? 3 : PILL_TOP;

  const lineDown = lineOpen && !open && !fanOpen && !slim && !fullscreenHidden;
  const clipDown = clipOpen && !open && !fanOpen && !slim && !fullscreenHidden;
  // Big lines need the whole screen width: widen the window while one is down, and give it back
  // once the line has rolled up.
  const lineBig = useSettings((s) => !!s.lineBig) && !side;
  const wantWide = lineBig && (lineDown || clipDown);
  useEffect(() => {
    if (!isTauri) return;
    if (wantWide) return void api.setWide(true);
    const t = setTimeout(() => void api.setWide(false), 450);
    return () => clearTimeout(t);
  }, [wantWide]);
  // Resting on the closed notch: the quick bar slides out under it (not while a line is out).
  const quickDown = !!settings.quickBarOn && peek && !open && !fanOpen && !slim && !side && !lineDown && !clipDown && !dragging && !fullscreenHidden;
  // Opening the island (or the fan) rolls the line up for good.
  useEffect(() => {
    if (open || fanOpen) {
      closeLine();
      setLineHovered(false);
      closeClipLine();
      setClipLineHovered(false);
    }
  }, [open, fanOpen]);

  // A line is down: a click anywhere else on the screen rolls it up.
  useEffect(() => {
    const down = lineDown || clipDown;
    void api.setOutsideWatch(down).catch(() => {});
    if (!down) return;
    return on("island://outside-click", () => {
      closeLine();
      closeClipLine();
    });
  }, [lineDown, clipDown]);

  // ---- hit-rect reporting so only the island captures the mouse ----
  const reportRect = useCallback(() => {
    const el = ref.current;
    if (!el || useIsland.getState().fullscreenHidden) return void api.setHitRect(null);
    const r = el.getBoundingClientRect();
    // The Clothesline hangs below the island: while it's down, clicks there are ours too.
    const extras = [...el.querySelectorAll("[data-hit-extra]")].map((x) => x.getBoundingClientRect());
    const extra = extras.length ? extras.reduce((a, b) => new DOMRect(Math.min(a.left, b.left), Math.min(a.top, b.top), Math.max(a.right, b.right) - Math.min(a.left, b.left), Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top))) : null;
    if (extra) {
      const x = Math.min(r.left, extra.left), y = Math.min(r.top, extra.top);
      return void api.setHitRect({ x, y, w: Math.max(r.right, extra.right) - x, h: Math.max(r.bottom, extra.bottom) - y });
    }
    // Side deck: the click area reaches the screen's edge, so flinging the mouse there finds it.
    const pl = useSettings.getState().placement;
    if (pl === "left" || pl === "right") {
      // …and the Clothesline beside the tab, while it's out.
      const exs = [...el.querySelectorAll("[data-hit-extra]")].map((x) => x.getBoundingClientRect());
      const ex = exs.length ? exs.reduce((a, b) => new DOMRect(Math.min(a.left, b.left), Math.min(a.top, b.top), Math.max(a.right, b.right) - Math.min(a.left, b.left), Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top))) : undefined;
      const x0 = pl === "left" ? 0 : Math.min(r.left, ex?.left ?? r.left);
      const x1 = pl === "left" ? Math.max(r.right, ex?.right ?? r.right) : window.innerWidth + 2;
      const y0 = Math.min(r.top, ex?.top ?? r.top);
      const y1 = Math.max(r.bottom, ex?.bottom ?? r.bottom);
      return void api.setHitRect({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    void api.setHitRect({ x: r.left, y: r.top, w: r.width, h: r.height });
  }, []);
  // Mid-animation the click-through area only needs to be roughly right: send it a few times a
  // second (each send crosses into Rust), and exactly once the animation completes.
  const rafRef = useRef(0);
  const lastRect = useRef(0);
  const onUpdate = useCallback(() => {
    const now = performance.now();
    if (now - lastRect.current < 66) return;
    lastRect.current = now;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(reportRect);
  }, [reportRect]);
  // Something under the notch appeared after the rest (the quick bar's player): measure again,
  // or the mouse moving onto it counts as leaving.
  useEffect(() => {
    const again = () => {
      reportRect();
      setTimeout(reportRect, 150);
      setTimeout(reportRect, 400);
    };
    window.addEventListener("island:rect", again);
    return () => window.removeEventListener("island:rect", again);
  }, [reportRect]);
  // The line drops and rolls up on its own: keep the click area in step with it.
  useEffect(() => {
    reportRect();
    const t = [setTimeout(reportRect, 120), setTimeout(reportRect, 600)];
    return () => t.forEach(clearTimeout);
  }, [lineDown, clipDown, quickDown, reportRect]);
  const onAnimationComplete = useCallback(() => {
    reportRect();
    const isOpen = useIsland.getState().mode === "expanded";
    setPhase((p) => (isOpen ? "open" : p === "closing" || p === "open" ? "idle" : p));
  }, [reportRect]);
  useEffect(() => {
    reportRect();
    window.addEventListener("resize", reportRect);
    return () => window.removeEventListener("resize", reportRect);
  }, [reportRect, fullscreenHidden]);

  // ---- hover from the native cursor poller ----
  useEffect(
    () =>
      on("island://hover", (h) => {
        const s = useIsland.getState();
        s.set({ hovered: h, ...(h ? { sticky: false } : { hoverArmed: true, hoverPaused: false }) });
        if (h && s.mode === "idle") s.set({ mode: "peek" });
        if (!h && s.mode === "peek") s.set({ mode: "idle" });
      }),
    [],
  );

  // expand on hover (optional)
  useEffect(() => {
    if (!settings.expandOnHover || mode !== "peek" || !hoverArmed || hoverPaused) return;
    const t = setTimeout(() => {
      // Resting on a hanging line (or a picture on it) isn't asking for the island: opening it
      // would roll the line up from under the cursor.
      if (useLine.getState().hovered || useClipLine.getState().hovered) return;
      useIsland.getState().expand(activity?.opens);
    }, settings.hoverDelay);
    return () => clearTimeout(t);
  }, [mode, hoverArmed, hoverPaused, settings.expandOnHover, settings.hoverDelay, activity?.opens]);

  // Closing the island gives the keyboard back to the app you were in (when a shortcut opened it).
  const wasExpanded = useRef(false);
  useEffect(() => {
    if (wasExpanded.current && !expanded && document.hasFocus()) void api.restoreFocus();
    wasExpanded.current = expanded;
  }, [expanded]);

  // A read in progress keeps the island open, and it never collapses under you.
  useEffect(() => {
    if (!prompting) return;
    const s = useIsland.getState();
    if (s.mode !== "expanded") s.expand("prompter", null, true);
    s.hold(1);
    return () => useIsland.getState().hold(-1);
  }, [prompting]);

  // auto-collapse after the cursor leaves
  useEffect(() => {
    if (!expanded || hovered || sticky || dragging || holds > 0) return;
    const t = setTimeout(() => {
      if (isEditableTarget(document.activeElement) && document.hasFocus()) return;
      useIsland.getState().collapse();
    }, settings.collapseDelay);
    return () => clearTimeout(t);
  }, [expanded, hovered, sticky, dragging, holds, settings.collapseDelay]);

  useEffect(
    () =>
      on("island://blur", () => {
        const s = useIsland.getState();
        if (s.mode === "expanded" && !s.hovered && !s.dragging && s.holds === 0) s.collapse();
      }),
    [],
  );

  // ---- fullscreen auto-hide ----
  useEffect(
    () =>
      on("island://fullscreen", (fs) => {
        useIsland.getState().set({ fullscreenHidden: fs, ...(fs ? { mode: "idle" } : {}) });
        if (fs) {
          void api.setHitRect(null);
          setTimeout(() => useIsland.getState().fullscreenHidden && void api.setVisible(false), 450);
        } else {
          void api.setVisible(true);
        }
      }),
    [],
  );

  // ---- tray / global shortcut routing ----
  useEffect(
    () =>
      on("island://open", (target) => {
        const s = useIsland.getState();
        if (target === "toggle") return s.mode === "expanded" ? s.collapse() : s.expand(undefined, null, true);
        if (target === "settings") return s.set({ mode: "expanded", settingsOpen: true, sticky: true });
        if (target === "stash:clips") return s.expand("clipboard", null, true);
        if (target === "todos") return s.expand("todos", "new", true);
        if (target === "workshop") return s.expand("workshop", null, true);
        if (target === "media:toggle") return void mediaAction("toggle");
        if (target === "music:next") return void mediaAction("next");
        if (target === "music:prev") return void mediaAction("prev");
        if (target === "music:like") return likeWhatsPlaying();
        if (target === "discover") return s.expand("discover", null, true);
        if (target === "pet:roam") return togglePetOut();
        if (target === "prompter:toggle") return togglePrompter();
        if (target === "color:pick") {
          if (s.mode === "expanded") s.collapse();
          return pickColor();
        }
        if (target === "awake:toggle") {
          const on = !useSettings.getState().keepAwake;
          setKeepAwake(on);
          return showActivity({ id: "awake", priority: 80, ttl: 2200, width: 250, center: <span className="text-[11.5px] text-ink-2">Keep awake {on ? "on" : "off"}</span> });
        }
        if (target === "clips:toggle") {
          if (s.mode === "expanded") s.collapse();
          if (!toggleClipLine(9000))
            showActivity({ id: "clips-empty", priority: 80, ttl: 2600, width: 300, center: <span className="text-[11.5px] text-ink-2">Nothing copied yet · copy something first</span> });
          return;
        }
        if (target === "lines:toggle") {
          if (s.mode === "expanded") s.collapse();
          // Both out: both go up. Otherwise whichever isn't out comes down (one already out stays).
          const up = (st: { open: boolean; closing: boolean }) => st.open && !st.closing;
          const shotsUp = up(useLine.getState());
          const clipsUp = up(useClipLine.getState());
          if (shotsUp && clipsUp) {
            closeLine();
            closeClipLine();
            return;
          }
          const ms = Math.max(8000, useSettings.getState().clotheslineMs);
          const a = shotsUp || toggleLine(ms);
          const b = clipsUp || toggleClipLine(ms);
          if (!a && !b) showActivity({ id: "line-empty", priority: 80, ttl: 2600, width: 320, center: <span className="text-[11.5px] text-ink-2">Nothing to hang yet · take a screenshot or copy something</span> });
          return;
        }
        if (target === "line:toggle") {
          if (s.mode === "expanded") s.collapse();
          // Nothing to hang yet: say so on the closed pill (toasts only show in the open panel).
          if (!toggleLine(Math.max(8000, useSettings.getState().clotheslineMs)))
            showActivity({ id: "line-empty", priority: 80, ttl: 2600, width: 300, center: <span className="text-[11.5px] text-ink-2">No screenshots yet · Win+Shift+S takes one</span> });
          return;
        }
        if (target === "minimize") {
          const st = useSettings.getState();
          if (s.mode === "expanded") s.collapse();
          if (!st.minimized) s.set({ hoverArmed: false });
          return st.set({ minimized: !st.minimized });
        }
      }),
    [],
  );

  // ---- drag & drop (files, links from browsers, text) via the native drop target ----
  useEffect(() => {
    // WebView2 creates its child windows asynchronously; register once they exist. (In the
    // website demo there's no native drop target; it sends the same drag events itself.)
    const t1 = isTauri ? setTimeout(() => void api.initDropTarget(), 400) : undefined;
    const t2 = isTauri ? setTimeout(() => void api.initDropTarget(), 2500) : undefined;
    // Page px (from the native drop target) → the fan's own px.
    const local = (p: DragPayload) => {
      const r = ref.current?.getBoundingClientRect();
      return r && p.x != null && p.y != null ? { x: p.x - r.left, y: p.y - r.top } : null;
    };
    const release = () => {
      if (useIsland.getState().holds === 0) void api.setForceInteractive(false);
    };
    let entered = 0;
    // The side deck has no fan, and with Tools open the files go straight in its tray: then the
    // drop adds them to Tools → Files instead.
    let trayFiles: Promise<WorkshopProbe[]> | null = null;
    const off = on("island://drag", (p) => {
      const s = useIsland.getState();
      if (s.outgoingDrag) return; // our own row being dragged out
      if (p.phase === "enter") {
        if (p.kind === "unknown") return;
        s.set({ dragging: true, dragKind: p.kind, dragCount: p.count });
        const ticket = ++entered;
        const toStash = () => {
          if (s.mode !== "expanded" || s.active !== "stash") s.expand("stash", p.kind === "files" ? "files" : p.kind === "link" ? "links" : null);
        };
        if (p.kind === "files" && p.files.length && s.mode === "expanded" && s.active === "workshop") {
          trayFiles = api.workshopProbe(p.files);
          s.expand("workshop", "files");
        } else if (p.kind === "files" && p.files.length && useWorkshop.getState().fanOnDrag) {
          // Files: fan out into the Workshop if it can do something with them.
          void api.workshopProbe(p.files).then((probes) => {
            if (ticket !== entered || !useIsland.getState().dragging) return;
            if (!workshopFits(probes)) return toStash();
            if ((useSettings.getState().placement ?? "top") !== "top") {
              trayFiles = Promise.resolve(probes);
              return useIsland.getState().expand("workshop", "files");
            }
            if (useIsland.getState().mode === "expanded") useIsland.getState().collapse();
            // The whole island takes the drag while the fan is out, so it can't slip away
            // while the fan is still growing under the pointer.
            void api.setForceInteractive(true);
            openFan(probes);
          });
        } else toStash();
        play("tick");
      } else if (p.phase === "over") {
        const pt = local(p);
        if (pt && useWorkshop.getState().fan) fanPointer(pt.x, pt.y);
      } else if (p.phase === "leave") {
        entered++;
        trayFiles = null;
        s.set({ dragging: false });
        if (useWorkshop.getState().fan) {
          closeFan();
          release();
        }
      } else if (p.phase === "drop") {
        entered++;
        s.set({ dragging: false });
        const fan = useWorkshop.getState().fan;
        if (fan) {
          const pt = local(p);
          const target = pt ? fanTarget(pt.x, pt.y) : null;
          const files = fan.files;
          closeFan();
          release();
          if (target) void startJob(target.action, target.choice, files);
          return;
        }
        if (trayFiles) {
          const files = trayFiles;
          trayFiles = null;
          play("pop");
          void files.then((probes) => {
            addPicked(probes);
            const st = useIsland.getState();
            if (st.mode !== "expanded" || st.active !== "workshop") st.expand("workshop", "files");
          });
          return;
        }
        void handleDrop(p);
      }
    });
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      off();
    };
  }, []);

  // ---- keyboard ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useIsland.getState();
      if (s.mode !== "expanded") return;
      if (usePrompter.getState().phase !== "idle") return; // the teleprompter has its own keys
      if (e.key === "Escape") {
        if (s.helpOpen) return s.set({ helpOpen: false });
        if (isEditableTarget(e.target)) return (e.target as HTMLElement).blur();
        return s.collapse();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        return s.set({ settingsOpen: !s.settingsOpen });
      }
      if (e.ctrlKey && e.key === "Tab") {
        e.preventDefault();
        const i = enabled.indexOf(groupOf(s.active).id);
        return s.setActive(enabled[(i + (e.shiftKey ? -1 : 1) + enabled.length) % enabled.length], null, true);
      }
      if (e.altKey && !e.ctrlKey && /^Digit\d$/.test(e.code)) {
        e.preventDefault();
        const n = Number(e.code.slice(5));
        const ws = useWorkspaces.getState();
        const target = n === 0 ? ALL : ws.workspaces[n - 1]?.id;
        if (target) {
          ws.setCurrent(target);
          play("tick");
        }
        return;
      }
      if (isEditableTarget(e.target) || e.ctrlKey || e.altKey || e.metaKey) return;
      // ? — the shortcuts cheat sheet.
      if (e.key === "?") {
        e.preventDefault();
        return s.set({ helpOpen: !s.helpOpen });
      }
      // / — jump to this tab's search or input box.
      if (e.key === "/") {
        const field = document.querySelector<HTMLElement>("[data-island-content] input:not([type=checkbox]):not([type=time]), [data-island-content] textarea");
        if (field) {
          e.preventDefault();
          field.focus();
        }
        return;
      }
      // ← / → (and Home / End) move between tabs.
      const i = enabled.indexOf(groupOf(s.active).id);
      const go = (j: number) => {
        e.preventDefault();
        s.setActive(enabled[(j + enabled.length) % enabled.length], null, true);
      };
      if (e.key === "ArrowRight") return go(i + 1);
      if (e.key === "ArrowLeft") return go(i - 1);
      if (e.key === "Home") return go(0);
      if (e.key === "End") return go(enabled.length - 1);
      const n = Number(e.key);
      if (n >= 1 && n <= enabled.length) s.setActive(enabled[n - 1], null, true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);

  // Volume changed outside the island (keyboard keys, Windows' slider): show the level briefly.
  // Changes made from the island itself are skipped by the volume feed (see state/live.ts).
  useEffect(
    () =>
      useLive.subscribe((s, p) => {
        const a = s.volume, b = p.volume;
        if (a.level === b.level && a.muted === b.muted) return;
        if (!useSettings.getState().volumeHud || useIsland.getState().mode === "expanded") return;
        // The first reading after start-up isn't a change you made.
        if (Date.now() - BOOT_AT < 5000) return;
        showActivity({ id: "volume", priority: 99, ttl: 1400, width: 230, center: <VolumeHud level={a.level} muted={a.muted} /> });
      }),
    [],
  );
  useEffect(
    () =>
      useLive.subscribe((s, p) => {
        if (s.brightness === null || p.brightness === null || s.brightness === p.brightness) return;
        if (!useSettings.getState().volumeHud || useIsland.getState().mode === "expanded" || Date.now() - BOOT_AT < 5000) return;
        showActivity({ id: "volume", priority: 99, ttl: 1400, width: 230, center: <BrightnessHud level={s.brightness} /> });
      }),
    [],
  );

  const lastStep = useRef(0);
  const onWheel = (e: React.WheelEvent) => {
    if (expanded || slim) return;
    const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    const delta = horizontal ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 4) return;
    // Ctrl+scroll: screen brightness.
    if (e.ctrlKey) {
      const b = useLive.getState().brightness;
      if (b === null) return;
      const next = Math.min(100, Math.max(0, b + (e.deltaY < 0 ? 5 : -5)));
      changeBrightness(next);
      showActivity({ id: "volume", priority: 99, ttl: 1300, width: 230, center: <BrightnessHud level={next} /> });
      return;
    }
    const onMusic = !activity || activity.key === "media" || activity.key === "volume";
    // Sideways (touchpad swipe, Shift+wheel) flips through the live cards; so does the wheel on
    // any card that isn't music. A touchpad fires a burst of events per swipe: one step per gesture.
    if (horizontal || e.shiftKey || !onMusic) {
      const now = Date.now();
      if (now - lastStep.current < 320) return;
      if (stepDeck(delta > 0 ? 1 : -1)) {
        lastStep.current = now;
        play("tick");
        return;
      }
      if (horizontal) return;
    }
    // Settings → Now playing → Scroll for volume.
    if (!useSettings.getState().npScrollVolume) return;
    const { level, muted } = useLive.getState().volume;
    const next = Math.min(1, Math.max(0, (muted ? 0 : level) + (e.deltaY < 0 ? 0.04 : -0.04)));
    changeVolume(next);
    showActivity({ id: "volume", priority: 99, ttl: 1300, width: 230, center: <VolumeHud level={next} muted={false} /> });
  };

  // A click on the closed island (or, on the side deck, a press without a drag).
  const openFromPill = () => {
    if (expanded) return;
    if (activity?.onClick) return activity.onClick();
    // Opened with a finger (the website on a phone): stay open until a tap outside, since
    // lifting the finger reads as the cursor leaving.
    useIsland.getState().expand(activity?.opens ?? (active || "home"), null, lastPointer.current === "touch");
  };
  useEffect(
    () =>
      on("island://side-click", () => {
        setDraggingSide(false);
        openFromPill();
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activity, active, expanded],
  );

  // Shadows live on separate layers and only their opacity animates (compositor-only), instead
  // of interpolating box-shadow strings every frame.
  const glow = playing && settings.useArtworkAccent && !open && !slim;
  const fade = { transition: "opacity 260ms cubic-bezier(0.22, 1, 0.36, 1)" } as const;

  return (
    <div className={`pointer-events-none flex h-full w-full ${side === "left" ? "items-center justify-start" : side === "right" ? "items-center justify-end" : "justify-center"}`}>
      <motion.div
        ref={ref}
        onUpdate={onUpdate}
        onAnimationComplete={onAnimationComplete}
        initial={{ y: -60, opacity: 0, width: 120, height: IDLE_H }}
        animate={{
          width,
          height,
          y: side ? (open || fanOpen ? 0 : sideShift) : fullscreenHidden ? -(height * pillScale + 24) : top,
          x: !side ? 0 : fullscreenHidden || sideSwap === "out" ? (side === "left" ? -1 : 1) * (width + 24) : side === "left" ? (notch ? 0 : PILL_TOP) : notch ? 0 : -PILL_TOP,
          scale: pillScale,
          opacity: fullscreenHidden || sideSwap === "out" ? 0 : 1,
          borderTopLeftRadius: corners.tl,
          borderTopRightRadius: corners.tr,
          borderBottomLeftRadius: corners.bl,
          borderBottomRightRadius: corners.br,
        }}
        transition={draggingSide ? { ...(settings.reduceMotion ? { duration: 0.12 } : paced(fanOpen ? FAN_OPEN : open ? (phase === "open" ? RESIZE : EXPAND) : phase === "closing" ? { ...COLLAPSE, delay: 0.05 } : HOVER, MOTION_FACTOR[settings.motionSpeed ?? "smooth"] ?? 1)), y: { duration: 0 } } : side && !open && !fanOpen ? { ...(settings.reduceMotion ? { duration: 0.12 } : paced(fanOpen ? FAN_OPEN : open ? (phase === "open" ? RESIZE : EXPAND) : phase === "closing" ? { ...COLLAPSE, delay: 0.05 } : HOVER, MOTION_FACTOR[settings.motionSpeed ?? "smooth"] ?? 1)), y: { type: "spring", stiffness: 420, damping: 38 } } : settings.reduceMotion ? { duration: 0.12 } : paced(fanOpen ? FAN_OPEN : open ? (phase === "open" ? RESIZE : EXPAND) : phase === "closing" ? { ...COLLAPSE, delay: 0.05 } : HOVER, MOTION_FACTOR[settings.motionSpeed ?? "smooth"] ?? 1)}
        onPointerDown={(e) => {
          lastPointer.current = e.pointerType;
          if (side && !expanded && e.button === 0 && isTauri && !(e.target as HTMLElement).closest("button, [data-own-drag]")) {
            // Windows' own window drag, from the very first pixel (no wait for the mouse to move:
            // that wait is what made it feel stuck). Letting go without moving is a click: the
            // native side reports it back as island://side-click.
            justDragged.current = true;
            setTimeout(() => (justDragged.current = false), 600);
            setDraggingSide(true);
            void api.sideDragStart(e.clientX, e.clientY);
            return;
          }
          // The website demo has no window to move: the tab slides within the page instead.
          if (side && !expanded && e.button === 0 && !isTauri) {
            sideDrag.current = { x: e.screenX, y: e.screenY, moved: false, pending: 0, busy: false, pos: settings.sidePos ?? 0.5 };
            // Keep the mouse while it's pressed: a quick drag leaves the narrow tab before it
            // counts as a drag, and the window would let the movement fall through to the desktop.
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            void api.setForceInteractive(true);
          }
        }}
        onPointerMove={(e) => {
          const d = sideDrag.current;
          if (!d || !(e.buttons & 1)) return;
          // Screen position, not window position: the window itself may move during the drag.
          const dy = e.screenY - d.y;
          if (!d.moved && Math.abs(dy) < 4 && Math.abs(e.screenX - d.x) < 4) return;
          if (!d.moved) {
            d.moved = true;
            setDraggingSide(true);
          }
          d.y = e.screenY;
          d.pending += dy;
          sendDrag();
        }}
        onPointerUp={() => {
          const d = sideDrag.current;
          sideDrag.current = null;
          // A plain click (or the in-window drag): give the mouse back. (Windows' drag gives it back itself.)
          if (d && !(isTauri && d.moved) && useIsland.getState().holds === 0) void api.setForceInteractive(false);
          if (!d?.moved) return;
          setDraggingSide(false);
          // A drag never counts as a click; remember the spot.
          justDragged.current = true;
          setTimeout(() => (justDragged.current = false), 50);
          if (isTauri) setTimeout(() => useSettings.getState().set({ sidePos: sideDrag.current?.pos ?? d.pos }), 120);
        }}
        onClick={() => {
          if (justDragged.current) return;
          openFromPill();
        }}
        onWheel={onWheel}
        // In a browser (the website demo) there's no native cursor poller: hover comes from here.
        // A finger isn't a hover: on touch, taps open and close it instead.
        onPointerEnter={isTauri ? undefined : (e) => e.pointerType !== "touch" && emitLocal("island://hover", true)}
        onPointerLeave={isTauri ? undefined : (e) => e.pointerType !== "touch" && emitLocal("island://hover", false)}
        className={`pointer-events-auto relative overflow-visible ${expanded ? "" : "clickable"}`}
        style={{ cursor: side && !expanded ? "grab" : undefined, originX: side === "left" ? 0 : side === "right" ? 1 : 0.5, originY: side ? 0.5 : 0, ["--island-surface" as string]: `rgb(5 5 7 / ${(open ? Math.max(60, settings.panelOpacity ?? 100) : settings.pillOpacity ?? 100) / 100})` }}
      >
        {/* One constant, modest shadow: nothing swaps or fades in when the morph ends. */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ borderRadius: "inherit", boxShadow: "0 10px 28px -10px rgba(0,0,0,0.75)", opacity: slim ? 0 : 1, ...fade }}
        />
        <div
          className="pointer-events-none absolute inset-0"
          // --beat: the music's pulse (0 when nothing plays, or with "moves with the music" off).
          style={{ borderRadius: "inherit", boxShadow: "0 calc(6px + var(--beat, 0) * 4px) calc(22px * var(--glow, 1) * (1 + var(--beat, 0) * 1.4)) calc(-6px + var(--beat, 0) * 3px) color-mix(in oklab, var(--accent) min(100%, calc(60% * var(--glow, 1) * (0.75 + var(--beat, 0) * 0.9))), transparent)", opacity: glow ? "min(1, var(--glow, 1))" : petNear || slimHover ? 1 : 0, ...fade }}
        />
        {/* The island's surface: solid by default; Appearance → Transparency lets it go glassy. */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ borderRadius: "inherit", background: "var(--island-surface)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.05)", transition: "background 260ms ease" }}
        />

        <AnimatePresence>{lineDown && <Clothesline key={side ?? "top"} pillW={width} side={side} />}</AnimatePresence>
        <AnimatePresence>{quickDown && <QuickBar key="quick" />}</AnimatePresence>
        <AnimatePresence>{clipDown && <ClipLine key={`clips-${side ?? "top"}`} side={side} below={lineDown} />}</AnimatePresence>

        {notch && !side && (
          <div style={{ opacity: slim ? 0 : 1, ...fade }}>
            <svg className="absolute top-0 -left-[11px] h-[12px] w-[12px]" viewBox="0 0 10 10">
              <path d="M10 0 V10 Q10 0 0 0 Z" fill="var(--island-surface)" />
            </svg>
            <svg className="absolute top-0 -right-[11px] h-[12px] w-[12px]" viewBox="0 0 10 10">
              <path d="M0 0 V10 Q0 0 10 0 Z" fill="var(--island-surface)" />
            </svg>
          </div>
        )}

        <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: "inherit" }}>
          <motion.div
            className="absolute inset-0"
            initial={false}
            animate={{ opacity: open || slim || petNear || fanOpen ? 0 : 1 }}
            transition={open ? { duration: 0.12, ease: "easeOut" } : { duration: 0.22, delay: phase === "closing" ? 0.16 : 0, ease: [0.22, 1, 0.36, 1] }}
            style={{ pointerEvents: open || slim ? "none" : "auto" }}
          >
            {side ? <SideContent activity={activity} peek={peek} side={side} /> : <CollapsedContent activity={activity} peek={peek} />}
          </motion.div>

          {/* Live hint while slim: a thin accent line when something is playing/running. */}
          <div
            className="pointer-events-none absolute inset-x-3 bottom-[1.5px] h-[2px] rounded-full"
            style={{ background: "var(--accent)", opacity: slim && activity ? 0.9 : 0, ...fade }}
          />
          <div
            className="pointer-events-none absolute inset-0 grid place-items-center"
            style={{ opacity: slimHover ? 1 : 0, transition: "opacity 180ms ease-out" }}
          >
            <span className="h-[3px] w-8 rounded-full bg-white/40" />
          </div>

          <AnimatePresence>{petNear && !open && <HomeZone vertical={!!side} />}</AnimatePresence>

          <AnimatePresence>
            {fanOpen && (
              <motion.div key="fan" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.16 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
                <WorkshopFan />
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {open && showContent && (
              <motion.div
                key="expanded"
                className="absolute inset-0"
                // Opacity + a tiny slide only: scaling text makes Chromium re-raster it when the
                // animation ends, which shows up as a flicker on the last frame.
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } }}
                exit={{ opacity: 0, transition: { duration: 0.1, ease: "easeIn" } }}
              >
                <ExpandedContent width={target.w} height={target.h} />
              </motion.div>
            )}
          </AnimatePresence>
          <div
            className="pointer-events-none absolute inset-x-6 top-0 h-px"
            style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.12), transparent)", opacity: open ? 1 : 0, ...fade }}
          />
        </div>
      </motion.div>
    </div>
  );
}

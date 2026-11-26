import { create } from "zustand";
import { persist } from "../lib/persist";
import { DEFAULT_TAB_ORDER } from "../modules/groups";

export type IslandStyle = "notch" | "pill";
/** Settings → Appearance: how big the closed notch is, the minimized bar, and the open panel. */
export type NotchSize = "small" | "medium" | "large";
export type SlimSize = "thin" | "medium" | "thick";
export type PanelSize = "auto" | "small" | "medium" | "large";
export const NOTCH_SCALE: Record<NotchSize, number> = { small: 0.86, medium: 1, large: 1.16 };
export const SLIM_SCALE: Record<SlimSize, { h: number; w: number }> = { thin: { h: 5, w: 0.85 }, medium: { h: 8, w: 1 }, thick: { h: 12, w: 1.15 } };
/** null = fit the screen (window.rs picks the zoom). */
export const PANEL_ZOOM: Record<PanelSize, number | null> = { auto: null, small: 0.82, medium: 1, large: 1.15 };
export type PetKind = "cat" | "dog" | "panda" | "orb";

export type HomeWidgetId = "now" | "media" | "calendar" | "tasks" | "focus" | "stats" | "water" | "breaks" | "prompter" | "agents" | "recent";
export interface HomeLayout {
  greeting: boolean;
  showDate: boolean;
  showPet: boolean;
  clock24: boolean;
  widgets: { id: HomeWidgetId; on: boolean }[];
}
export const DEFAULT_HOME: HomeLayout = {
  greeting: true,
  showDate: true,
  showPet: true,
  clock24: false,
  widgets: [
    { id: "now", on: true },
    { id: "media", on: true },
    { id: "calendar", on: true },
    { id: "tasks", on: true },
    { id: "focus", on: true },
    { id: "stats", on: true },
    { id: "water", on: false },
    { id: "breaks", on: false },
    { id: "prompter", on: false },
    { id: "agents", on: false },
    { id: "recent", on: false },
  ],
};

export const ACCENTS = {
  violet: "#8b7bff",
  sky: "#4fb4ff",
  mint: "#3fe0b0",
  peach: "#ff9f6e",
  rose: "#ff6f9c",
  lemon: "#ffd24a",
} as const;
export type AccentName = keyof typeof ACCENTS;

export interface SettingsState {
  islandStyle: IslandStyle;
  /** User shrank the island to a slim bar (hover the bar to bring it back). */
  minimized: boolean;
  notchSize: NotchSize;
  slimSize: SlimSize;
  panelSize: PanelSize;
  expandOnHover: boolean;
  hoverDelay: number;
  collapseDelay: number;
  showClock: boolean;
  /** Master switch for Mochi: off hides the pet everywhere (pill, Home, desktop, reminders). */
  petEnabled: boolean;
  /** The living notch: a pair of eyes in the middle of the closed island. */
  livingNotch: boolean;
  /** Where the island lives: the top of the screen, or a side deck on the left or right edge. */
  placement: "top" | "left" | "right";
  /** Side deck: where its tab sits along the edge (0 = top … 1 = bottom). Drag the tab to move it. */
  sidePos: number;
  /** Screenshots hang on a line under the closed island for a few seconds. */
  clothesline: boolean;
  /** Keep awake: Windows doesn't sleep while it's on. */
  keepAwake: boolean;
  /** The screen stays on too (not just the PC). */
  keepAwakeScreen: boolean;
  /** For how long it stays on when turned on, in minutes (0 = until you turn it off). */
  keepAwakeFor: number;
  /** When this run of it ends (ms timestamp; 0 = no end). */
  keepAwakeUntil: number;
  /** On battery, stop at this charge (0 = never). */
  keepAwakeLowBattery: number;
  /** A small cup on the closed island while it's on. */
  keepAwakeCup: boolean;
  clotheslineMs: number;
  /** How many pictures hang on the line at once (the side deck shows a couple fewer). */
  clotheslineCount: number;
  /** Both lines stretch across the whole width of the screen, with bigger pictures and notes (top only). */
  lineBig: boolean;
  /** Tools shows a Colours tab (history of picked colours). The picker itself, Ctrl+Alt+K, always works. */
  toolsColours: boolean;
  /** Shortcuts for the screenshot line, the copied line and both ("" = none). */
  lineKeys: { shots: string; clips: string; both: string; color?: string };
  /** The clipboard line also drops down by itself when you copy something. */
  clipLineOnCopy: boolean;
  /** A quick card on the notch when Caps / Num / Scroll Lock is switched. */
  lockKeysHud: boolean;
  /** The quick bar: round buttons that slide out under the notch when you rest on it. */
  quickBarOn: boolean;
  /** Which buttons, in order. */
  quickBar: string[];
  /** A small "A" next to the clock while Caps Lock is on. */
  capsBadge: boolean;
  livingNotchFollow: boolean;
  livingNotchColor: "white" | "accent";
  /** The pet's home (kennel, cat tree, bamboo…) on Home and in the Pet room. */
  petHome: boolean;
  /** Agents' pets also stand on the desktop, above the taskbar (the agent dock). */
  /** With Mochi off, keep animal pets for coding agents anyway (otherwise they show simple badges). */
  agentPetsWithoutMochi: boolean;
  agentDock: boolean;
  /** Where you dragged the agent pets to (physical px); null = bottom-right above the taskbar. */
  agentDockPos: [number, number] | null;
  showPetInPill: boolean;
  accent: AccentName;
  useArtworkAccent: boolean;
  /** How strong the colour glow around the island and behind album art is (0–100). */
  glowStrength: number;
  /** How much the glow swells and fades with the music (0 = steady, 100 = a lot). */
  glowBeat: number;
  /** The eyes, the face and the pet bob along to what's playing. */
  beatFace: boolean;
  /** How solid the island is, closed and open (40–100; 100 = solid). */
  pillOpacity: number;
  panelOpacity: number;
  sounds: boolean;
  /** Show volume changes made outside the island (keyboard keys, Windows' slider) on the pill. */
  volumeHud: boolean;
  /** Download new versions in the background (you still choose when to restart). */
  autoUpdate: boolean;
  monitor: number;
  autohideFullscreen: boolean;
  clipboardCapture: boolean;
  /** Also save copied images (screenshots, "Copy image"). */
  clipboardImages: boolean;
  clipHistoryLimit: number;
  linkPreviews: boolean;
  moduleOrder: string[];
  /** Tab order (see modules/groups.ts). */
  tabOrder: string[];
  disabledModules: string[];
  reduceMotion: boolean;
  home: HomeLayout;
  /** The pet's eyes track the mouse pointer. */
  petEyesFollow: boolean;
  /** Auto-clear notification history after this long ("never" keeps it, capped at 120). */
  alertRetention: "1h" | "24h" | "7d" | "never";
  /** Remove finished agent sessions after this long. */
  sessionRetention: "5m" | "15m" | "1h" | "never";
  /** Show Windows notifications from other apps in the island. */
  mirrorNotifications: boolean;
  /** Keep the pet / island out of screen shares and recordings. */
  hidePetFromCapture: boolean;
  hideIslandFromCapture: boolean;
  onboarded: boolean;
  // ── Now playing ──
  /** Music shows on the closed island. */
  npInPill: boolean;
  /** …with the song's title (off: just the artwork and the bars). */
  npPillTitle: boolean;
  /** The little equalizer bars. */
  npBars: boolean;
  /** Keep the card on the closed island while paused. */
  npWhenPaused: boolean;
  /** Scrolling on the closed island changes the volume. */
  npScrollVolume: boolean;
  /** The open view: blurred artwork behind it, the seek bar, the volume slider. */
  npBackdrop: boolean;
  npSeek: boolean;
  npVolume: boolean;
  // ── Motion ──
  /** How every open, close and morph feels. */
  motionSpeed: MotionSpeed;
  set: (patch: Partial<Omit<SettingsState, "set">>) => void;
}

export type MotionSpeed = "snappy" | "smooth" | "relaxed";
/** Multiplies the length of the island's animations. */
export const MOTION_FACTOR: Record<MotionSpeed, number> = { snappy: 0.78, smooth: 1, relaxed: 1.3 };

export const RETENTION_MS: Record<string, number> = { "5m": 5 * 60_000, "15m": 15 * 60_000, "1h": 3_600_000, "24h": 86_400_000, "7d": 7 * 86_400_000, never: Infinity };

export const DEFAULT_MODULE_ORDER = ["home", "discover", "media", "agenda", "todos", "calendar", "stash", "docs", "clipboard", "workshop", "timer", "prompter", "wellness", "alerts", "agents", "stats", "bluetooth", "pet", "learn"];

/** Every setting's default: what Reset goes back to. */
export const DEFAULT_SETTINGS: Omit<SettingsState, "set"> = {
  islandStyle: "notch",
  minimized: false,
  notchSize: "medium",
  slimSize: "medium",
  panelSize: "auto",
  expandOnHover: false,
  hoverDelay: 350,
  collapseDelay: 450,
  showClock: true,
  petEnabled: true,
  livingNotch: true,
  placement: "top",
  sidePos: 0.5,
  clothesline: true,
  keepAwake: false,
  keepAwakeScreen: true,
  keepAwakeFor: 0,
  keepAwakeUntil: 0,
  keepAwakeLowBattery: 20,
  keepAwakeCup: true,
  clotheslineMs: 8000,
  clotheslineCount: 6,
  lineBig: false,
  toolsColours: false,
  lineKeys: { shots: "Ctrl+Alt+KeyH", clips: "Ctrl+Alt+KeyV", both: "Ctrl+Alt+KeyL" },
  clipLineOnCopy: false,
  lockKeysHud: true,
  quickBarOn: true,
  quickBar: ["shots", "clips", "mic", "media", "color", "timer", "awake"],
  capsBadge: true,
  livingNotchFollow: true,
  livingNotchColor: "white",
  petHome: true,
  agentPetsWithoutMochi: false,
  agentDock: false,
  agentDockPos: null,
  showPetInPill: true,
  accent: "violet",
  useArtworkAccent: true,
  glowStrength: 55,
  glowBeat: 60,
  beatFace: true,
  pillOpacity: 100,
  panelOpacity: 100,
  sounds: true,
  volumeHud: true,
  autoUpdate: true,
  monitor: -1,
  autohideFullscreen: true,
  clipboardCapture: true,
  clipboardImages: true,
  clipHistoryLimit: 200,
  linkPreviews: true,
  moduleOrder: DEFAULT_MODULE_ORDER,
  tabOrder: DEFAULT_TAB_ORDER,
  disabledModules: [],
  reduceMotion: false,
  home: DEFAULT_HOME,
  petEyesFollow: true,
  alertRetention: "24h",
  sessionRetention: "15m",
  mirrorNotifications: true,
  hidePetFromCapture: true,
  hideIslandFromCapture: false,
  onboarded: false,
  npInPill: true,
  npPillTitle: true,
  npBars: true,
  npWhenPaused: true,
  npScrollVolume: true,
  npBackdrop: true,
  npSeek: true,
  npVolume: true,
  motionSpeed: "smooth",
};

export const useSettings = create<SettingsState>((set) => ({
  ...DEFAULT_SETTINGS,
  set: (patch) => set(patch),
}));

/** Puts these settings back to their defaults. */
export function resetSettings(keys: (keyof typeof DEFAULT_SETTINGS)[]) {
  useSettings.getState().set(Object.fromEntries(keys.map((k) => [k, DEFAULT_SETTINGS[k]])) as Partial<typeof DEFAULT_SETTINGS>);
}

/** Everything back to how it came (your data, monitor choice and the finished intro stay). */
export function resetAllSettings() {
  const keep = new Set<string>(["onboarded", "monitor", "agentDockPos"]);
  resetSettings((Object.keys(DEFAULT_SETTINGS) as (keyof typeof DEFAULT_SETTINGS)[]).filter((k) => !keep.has(k)));
}

export const hydrateSettings = () =>
  persist(useSettings, {
    key: "settings",
    version: 4,
    migrations: {
      1: (d) => d,
      // v3: automatic slim modes replaced by a manual minimize button.
      2: ({ slimMode: _s, ...d }) => ({ ...d, minimized: false }),
      // v4: the "Right now" card belongs at the top of Home.
      3: (d) => {
        const w: { id: string }[] | undefined = d.home?.widgets;
        const i = w?.findIndex((x) => x.id === "now") ?? -1;
        if (!w || i <= 0) return d;
        return { ...d, home: { ...d.home, widgets: [w[i], ...w.slice(0, i), ...w.slice(i + 1)] } };
      },
    },
    pick: ({ set: _s, ...rest }) => rest,
    apply: (d) => {
      // Keep module order valid when new modules ship in later versions.
      const known = new Set(DEFAULT_MODULE_ORDER);
      const order = (d.moduleOrder ?? []).filter((m: string) => known.has(m));
      // A new module goes right after its neighbour in the default order (e.g. Agents after Alerts).
      DEFAULT_MODULE_ORDER.forEach((m, i) => {
        if (order.includes(m)) return;
        const after = order.indexOf(DEFAULT_MODULE_ORDER[i - 1]);
        order.splice(after >= 0 ? after + 1 : order.length, 0, m);
      });
      // Keep Home widgets valid as new ones ship.
      const home: HomeLayout = { ...DEFAULT_HOME, ...(d.home ?? {}) };
      const widgets = home.widgets.filter((w) => DEFAULT_HOME.widgets.some((x) => x.id === w.id));
      // A new widget goes right after its neighbour in the default list (e.g. Calendar after Now playing).
      DEFAULT_HOME.widgets.forEach((w, i) => {
        if (widgets.some((x) => x.id === w.id)) return;
        const after = widgets.findIndex((x) => x.id === DEFAULT_HOME.widgets[i - 1]?.id);
        widgets.splice(i === 0 ? 0 : after >= 0 ? after + 1 : widgets.length, 0, w);
      });
      home.widgets = widgets;
      // Tabs (groups of modules): keep the saved order, add any new tab after its neighbour.
      const tabs = (d.tabOrder ?? []).filter((t: string) => DEFAULT_TAB_ORDER.includes(t));
      DEFAULT_TAB_ORDER.forEach((t, i) => {
        if (tabs.includes(t)) return;
        const after = tabs.indexOf(DEFAULT_TAB_ORDER[i - 1]);
        tabs.splice(after >= 0 ? after + 1 : tabs.length, 0, t);
      });
      return { ...d, moduleOrder: order, tabOrder: tabs, home };
    },
  });

/** Whether coding agents are drawn as animal pets (else simple badges). */
export const agentPetsOn = () => {
  const s = useSettings.getState();
  return s.petEnabled || s.agentPetsWithoutMochi;
};

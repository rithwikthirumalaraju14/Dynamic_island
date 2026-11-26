/**
 * The island's tabs. Each tab is a group of one or more modules: Plan holds To-do and Calendar,
 * Focus holds Timer, Teleprompter and Wellness, and so on. A tab with several modules shows a
 * small switcher at the top and remembers the one you used last.
 *
 * `hidden` modules live in a tab without a switcher entry: they're opened from somewhere else
 * (System from Home's widget, Learn from Help) and show a Back bar instead.
 */
import { CalendarCheck, LibraryBig, Focus, Hammer, Home, Inbox, Music2, PawPrint, type LucideIcon } from "lucide-react";

export interface TabGroup {
  id: string;
  title: string;
  icon: LucideIcon;
  /** Modules in the switcher, in order. */
  modules: string[];
  /** Modules reachable inside this tab but not listed in its switcher. */
  hidden?: string[];
  /** Only shown while it's relevant (Music: while something plays). */
  contextual?: boolean;
  /** Opening the tab always lands here (instead of the module you used last). */
  landing?: string;
}

export const TAB_GROUPS: TabGroup[] = [
  // Device (system stats, Bluetooth) opens from its card on Home, with a Back bar.
  { id: "home", title: "Home", icon: Home, modules: ["home"], hidden: ["learn", "stats", "bluetooth"] },
  // Discover (search, play, and what comes next) first; Now playing (whatever else plays on the PC).
  { id: "music", title: "Music", icon: Music2, modules: ["discover", "media"] },
  { id: "plan", title: "Plan", icon: CalendarCheck, modules: ["agenda", "todos", "calendar"] },
  // Your things: what you saved, what you copied (in the middle, and where the tab opens) and docs.
  { id: "stash", title: "Library", icon: LibraryBig, modules: ["stash", "clipboard", "docs"], landing: "clipboard" },
  // The Workshop's tools (files, PDFs, phone, colours, text, QR), one click from the tab bar.
  { id: "tools", title: "Tools", icon: Hammer, modules: ["workshop"] },
  { id: "focus", title: "Focus", icon: Focus, modules: ["timer", "prompter", "wellness"] },
  { id: "activity", title: "Activity", icon: Inbox, modules: ["agents", "alerts"] },
  { id: "pet", title: "Pet", icon: PawPrint, modules: ["pet"] },
];

export const DEFAULT_TAB_ORDER = TAB_GROUPS.map((g) => g.id);
export const GROUPS: Record<string, TabGroup> = Object.fromEntries(TAB_GROUPS.map((g) => [g.id, g]));

/** The tab a module lives in. */
export function groupOf(moduleId: string): TabGroup {
  return TAB_GROUPS.find((g) => g.modules.includes(moduleId) || g.hidden?.includes(moduleId)) ?? GROUPS.home;
}

/** Every main view opens at this size, so the island doesn't jump between tabs. */
export const PANEL = { w: 640, h: 440 };

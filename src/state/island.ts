import { create } from "zustand";
import { GROUPS, groupOf } from "../modules/groups";
import { useSettings } from "./settings";

export type IslandMode = "idle" | "peek" | "expanded";

interface IslandState {
  mode: IslandMode;
  hovered: boolean;
  /** Opened via keyboard/tray: don't auto-collapse until the cursor has visited once. */
  sticky: boolean;
  fullscreenHidden: boolean;
  dragging: boolean;
  /** The desktop pet is being dragged over the island ("drop to bring home"). */
  petNear: boolean;
  dragKind: "files" | "link" | "text" | "unknown";
  dragCount: number;
  /** The module showing (a tab like Plan shows one of its modules, e.g. "todos"). */
  active: string;
  /** Per tab, the module you used last, so switching back lands where you were. */
  lastInTab: Record<string, string>;
  /** Sub-route a module can read (e.g. stash filter "clips"). */
  route: string | null;
  /** Bumped on every expand so modules can react to the same route again (e.g. refocus quick-add). */
  routeNonce: number;
  settingsOpen: boolean;
  settingsSection: string;
  /** The keyboard shortcuts cheat sheet (press ?). */
  helpOpen: boolean;
  /** Open popovers etc. that must keep the island expanded. */
  holds: number;
  /**
   * Whether resting the cursor may open the island (expand-on-hover, restore from minimized).
   * Cleared when you collapse or minimize with the cursor on the island, so it doesn't pop
   * straight back open; re-armed once the cursor leaves.
   */
  hoverArmed: boolean;
  /** The cursor is on the pill's minimize arrow: don't expand-on-hover underneath it. */
  hoverPaused: boolean;
  /** A stash row is being dragged *out* of the island; its own drop target should ignore it. */
  outgoingDrag: boolean;
  hold: (delta: 1 | -1) => void;
  expand: (module?: string, route?: string | null, sticky?: boolean) => void;
  collapse: () => void;
  /** `asTab`: the tab was clicked (Library's tab and its Saved part share the id "stash"). */
  setActive: (module: string, route?: string | null, asTab?: boolean) => void;
  set: (patch: Partial<IslandState>) => void;
}

export const useIsland = create<IslandState>((set, get) => ({
  mode: "idle",
  hovered: false,
  sticky: false,
  fullscreenHidden: false,
  dragging: false,
  petNear: false,
  dragKind: "files",
  dragCount: 0,
  active: "home",
  lastInTab: {},
  route: null,
  routeNonce: 0,
  settingsOpen: false,
  settingsSection: "general",
  holds: 0,
  helpOpen: false,
  hoverArmed: true,
  outgoingDrag: false,
  hoverPaused: false,
  hold: (delta) => set({ holds: Math.max(0, get().holds + delta) }),
  expand: (module, route = null, sticky = false) =>
    set({
      mode: "expanded",
      sticky,
      routeNonce: get().routeNonce + 1,
      ...(module ? { active: module, route, settingsOpen: false } : {}),
    }),
  collapse: () => {
    if (get().mode === "idle") return;
    const hovered = get().hovered;
    set({ mode: hovered ? "peek" : "idle", sticky: false, settingsOpen: false, helpOpen: false, hoverArmed: !hovered });
  },
  setActive: (id, route = null, asTab = false) => {
    const off = useSettings.getState().disabledModules;
    const g = GROUPS[id];
    let active = id;
    // A tab id ("plan", "focus"): open the module you used last there (if it's still on).
    if (g && (asTab || !g.modules.includes(id))) {
      const last = get().lastInTab[id];
      active = g.landing && !off.includes(g.landing) ? g.landing : last && !off.includes(last) ? last : (g.modules.find((m) => !off.includes(m)) ?? g.modules[0]);
    }
    const tab = groupOf(active);
    const lastInTab = tab.modules.includes(active) ? { ...get().lastInTab, [tab.id]: active } : get().lastInTab;
    set({ active, route, settingsOpen: false, lastInTab });
  },
  set: (patch) => set(patch),
}));

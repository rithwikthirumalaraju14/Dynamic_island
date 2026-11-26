import type { ComponentType, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** Content a module shows inside the collapsed island while something is "live". */
export interface Activity {
  /** Tells cards from the same module apart (e.g. one per agent session). */
  key?: string;
  /** Higher wins. Transients use 70+; media 40; timer 50. */
  priority: number;
  left?: ReactNode;
  right?: ReactNode;
  center?: ReactNode;
  /** Collapsed width in px while this activity is shown. */
  width?: number;
  /** Module to open when the collapsed island is clicked. */
  opens?: string;
  /** Custom click action instead of opening a module (e.g. jump to an agent's window). */
  onClick?: () => void;
  /**
   * Scroll or swipe on the collapsed pill (1 = down/right, -1 = up/left). Return true if it was
   * handled (e.g. stepping through stacked agent sessions); otherwise the wheel changes the volume.
   */
  onWheel?: (dir: 1 | -1) => boolean;
}

export interface IslandModule {
  id: string;
  title: string;
  icon: LucideIcon;
  /** Expanded island size in px. */
  size: { w: number; h: number };
  View: ComponentType;
  /** Hook evaluated every render of the collapsed island; return null when idle. */
  /** The live card(s) this module puts on the closed pill. */
  useActivity?: () => Activity | Activity[] | null;
  /** Shown in settings so users know what the module does. */
  description: string;
}

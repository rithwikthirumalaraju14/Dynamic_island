import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface Step {
  title: string;
  body: ReactNode;
  /**
   * What to spotlight: a data-tour id, "css:<selector>", or "text:<visible label>^N" (see find.ts).
   * None: the card sits in the middle.
   */
  target?: string;
  /** Tab to show while this step is open. */
  tab?: string;
  /** Settings section to show instead of a tab (the island opens Settings on it). */
  settings?: string;
  /**
   * Run when the step opens, e.g. to open a menu or add a sample item. May return a cleanup
   * that runs when the step closes (remove the sample, close the menu).
   */
  setup?: () => void | (() => void);
  /**
   * "Your turn": the step waits until the user does the thing. `watch` subscribes to whatever
   * changes (a store, an event) and calls `done` once; it returns its unsubscribe.
   */
  try?: { hint: string; watch: (done: () => void) => () => void };
  /** Where the card goes relative to the target. Default: wherever there's room. */
  place?: "above" | "below" | "side" | "inside";
  /**
   * Leave the whole island clickable instead of only the spotlight (for steps about
   * keyboard navigation, scrolling, dragging between areas).
   */
  free?: boolean;
}

export interface Level {
  id: string;
  title: string;
  /** One line for the Learn list. */
  blurb: string;
  group: "Start here" | "Tabs" | "Agents" | "Pets" | "Settings";
  icon: LucideIcon;
  steps: Step[];
}

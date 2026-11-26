import type { ReactNode } from "react";

/** A keyboard key in a tutorial card. */
export const K = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded-[5px] bg-white/10 px-1 py-[1px] font-mono text-[10px] text-ink ring-1 ring-white/10">{children}</kbd>
);

/** Bold lead-in words. */
export const B = ({ children }: { children: ReactNode }) => <b className="font-semibold text-ink">{children}</b>;

/** Target shorthands (see find.ts). */
export const css = (s: string) => `css:${s}`;
export const text = (label: string, up = 0) => `text:${label}${up ? `^${up}` : ""}`;
/** A tab button in the tab bar, by its title. */
export const tabBtn = (title: string) => css(`[data-tour="tabbar"] button[title^="${title}"]`);
/** The whole content area of the current tab. */
export const CONTENT = css("[data-island-content]");
/** A settings row, by its label. */
export const row = (label: string) => text(label, 2);

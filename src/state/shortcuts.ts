/**
 * The hanging lines' shortcuts (screenshots, copied, both), which you can change in Settings →
 * Workshop. They're stored like "Ctrl+Alt+KeyH" (the key's code, so they work on any keyboard
 * layout) and shown as "Ctrl Alt H".
 */
import { create } from "zustand";
import { api, isTauri } from "../lib/bridge";
import { useSettings } from "./settings";

export type LineKey = "shots" | "clips" | "both" | "color";
export const LINE_KEY_LABELS: Record<LineKey, string> = { shots: "Screenshots line", clips: "Copied line", both: "Both lines", color: "Pick a colour" };
export const DEFAULT_LINE_KEYS: Record<LineKey, string> = { shots: "Ctrl+Alt+KeyH", clips: "Ctrl+Alt+KeyV", both: "Ctrl+Alt+KeyL", color: "Ctrl+Alt+KeyK" };

/** Why a shortcut couldn't be used (taken by another app…), per line. */
export const useLineKeyErrors = create<Partial<Record<LineKey, string>>>(() => ({}));

/** "Ctrl+Alt+KeyH" → "Ctrl+Alt+H". */
export function prettyKey(k: string): string {
  if (!k) return "Off";
  return k
    .split("+")
    .map((p) => p.replace(/^Key/, "").replace(/^Digit/, "").replace(/^Super$/, "Win").replace(/^Arrow/, ""))
    .join("+");
}

export const lineKeys = () => ({ ...DEFAULT_LINE_KEYS, ...(useSettings.getState().lineKeys ?? {}) });

/** Hand the saved shortcuts to Windows (and note any that couldn't be taken). */
export async function applyLineKeys() {
  if (!isTauri) return;
  const k = lineKeys();
  const errs = await api.setLineShortcuts(k.shots, k.clips, k.both, k.color).catch(() => [null, null, null, null]);
  useLineKeyErrors.setState({ shots: errs[0] ?? undefined, clips: errs[1] ?? undefined, both: errs[2] ?? undefined, color: errs[3] ?? undefined }, true);
}

/** A key press → "Ctrl+Alt+KeyH", or null while it's only modifiers (or none are held). */
export function comboOf(e: KeyboardEvent): string | null {
  if (["Control", "Alt", "Shift", "Meta", "AltGraph"].includes(e.key)) return null;
  const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(Boolean) as string[];
  // A plain letter would fire every time you type it: it needs Ctrl, Alt or Win (F-keys are fine alone).
  if (!mods.some((m) => m !== "Shift") && !/^F\d{1,2}$/.test(e.code)) return null;
  return [...mods, e.code].join("+");
}

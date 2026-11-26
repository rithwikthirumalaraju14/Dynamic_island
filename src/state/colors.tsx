import { Pipette } from "lucide-react";
/**
 * Colours: pick any pixel on screen (Ctrl+Alt+K), and it's copied in your format, kept in a
 * history and shown on the pill with its swatch. The Colours tool in the Workshop shows the
 * history, every format and lighter/darker shades.
 */
import { useIsland } from "./island";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { motion } from "motion/react";
import { create } from "zustand";
import { api, isTauri, on } from "../lib/bridge";
import { persist } from "../lib/persist";
import { play } from "../lib/sound";
import { showActivity } from "./activities";
import { react } from "./pet";
import { useSettings } from "./settings";

export type ColorFormat = "hex" | "rgb" | "hsl";

interface ColorState {
  /** Newest first, "#rrggbb". */
  history: string[];
  format: ColorFormat;
  /** The one shown big in the Colours tool. */
  current: string | null;
}

export const useColors = create<ColorState>(() => ({ history: [], format: "hex", current: null }));

export const hydrateColors = () =>
  persist(useColors, { key: "colors", version: 1, pick: (s) => ({ history: s.history, format: s.format, current: s.current }), apply: (d) => d });

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

export function hslOf(hex: string): [number, number, number] {
  const [r, g, b] = rgbOf(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, Math.round(l * 100)];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)];
}

function hexOfHsl(h: number, s: number, l: number) {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** The colour written in a format: "#8b7cff", "rgb(139, 124, 255)", "hsl(247, 100%, 74%)". */
export function formatColor(hex: string, f: ColorFormat) {
  if (f === "rgb") return `rgb(${rgbOf(hex).join(", ")})`;
  if (f === "hsl") {
    const [h, s, l] = hslOf(hex);
    return `hsl(${h}, ${s}%, ${l}%)`;
  }
  return hex;
}

/** Lighter and darker versions, for the shades row. */
export function shadesOf(hex: string) {
  const [h, s, l] = hslOf(hex);
  return [-30, -15, 0, 15, 30].map((d) => hexOfHsl(h, s, Math.max(4, Math.min(96, l + d))));
}

/** Readable text on top of this colour. */
export const inkOn = (hex: string) => {
  const [r, g, b] = rgbOf(hex);
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#111" : "#fff";
};

export async function copyColor(hex: string, f: ColorFormat = useColors.getState().format) {
  const text = formatColor(hex, f);
  if (isTauri) await writeText(text);
  else await navigator.clipboard?.writeText(text).catch(() => {});
  return text;
}

/** Start picking (the island steps aside first). */
export function pickColor() {
  // The screen is frozen as it is right now: put the quick bar (and an open island) away first,
  // so they aren't in the picture.
  const s = useIsland.getState();
  const busy = s.mode !== "idle";
  if (busy) {
    if (s.mode === "expanded") s.collapse();
    s.set({ mode: "idle", hovered: false, hoverArmed: false });
  }
  setTimeout(() => void api.colorPickStart().catch((e) => pickerFailed(String(e))), busy ? 220 : 0);
}

/** The picker couldn't start: say why on the notch (it used to fail silently). */
function pickerFailed(why: string) {
  play("error");
  showActivity({
    id: "color",
    priority: 85,
    ttl: 6000,
    width: 420,
    left: (
      <span className="grid h-6 w-6 place-items-center rounded-full bg-[#ff6b6b]/20 text-[#ff9b9b]">
        <Pipette size={13} />
      </span>
    ),
    center: (
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-[11.5px] font-semibold text-ink">Couldn't pick a colour</span>
        <span className="truncate text-[10.5px] text-ink-3">{why}</span>
      </span>
    ),
  });
}

export function startColorFeeds() {
  const offFailed = on("color://failed", (why) => pickerFailed(why));
  const offPicked = on("color://picked", (hex) => {
    if (!hex) return;
    useColors.setState((s) => ({ current: hex, history: [hex, ...s.history.filter((h) => h !== hex)].slice(0, 30) }));
    void copyColor(hex).then((text) => {
      play("pop");
      if (useSettings.getState().petEnabled) react("love", 1800);
      showActivity({
        id: "color",
        priority: 85,
        ttl: 3200,
        width: 290,
        opens: "workshop",
        left: (
          <motion.span initial={{ scale: 0.3, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 480, damping: 18 }} className="block h-5 w-5 rounded-full ring-2 ring-white/25" style={{ background: hex }} />
        ),
        center: <span className="tabular truncate text-[12px] font-semibold text-ink">{text}</span>,
        right: <span className="text-[10.5px] font-semibold text-ink-3">Copied</span>,
      });
    });
  });
  return () => {
    offFailed();
    offPicked();
  };
}

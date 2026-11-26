/**
 * Talks to the live island in the iframe (demo.html): sends scenes, receives its shape, mode and
 * the coding-agent's progress. One small store so any section can react.
 *
 * Which scene the notch shows follows the page: every section registers the scene it wants
 * (`claim`), and whichever section is in the middle of the screen wins, scrolling either way.
 */
import { create } from "zustand";
import type { FromDemo, Scene, ToDemo } from "../demo/controller";
import { DOWNLOAD_URL } from "./ui";

export type AgentStep = Extract<FromDemo, { type: "agent" }>["step"];
export type { Scene };

interface NotchState {
  ready: boolean;
  /** The notch has been run through every scene once (hidden behind the welcome). */
  warmed: boolean;
  /** The welcome screen has finished and the page is showing. */
  entered: boolean;
  mode: string;
  rect: { x: number; y: number; w: number; h: number } | null;
  agent: AgentStep;
  /** The visitor has hovered or opened the notch at least once. */
  touched: boolean;
  /** The scene the notch is showing. */
  scene: Scene | "";
}

export const useNotch = create<NotchState>(() => ({ ready: false, warmed: false, entered: false, mode: "idle", rect: null, agent: "idle", touched: false, scene: "" }));

let frame: HTMLIFrameElement | null = null;
export const attachFrame = (f: HTMLIFrameElement | null) => void (frame = f);

let warming = false;

/**
 * Where the notch shows `text` (a row's title), in page coordinates, or null if it isn't showing.
 * The frame is the same origin as the page, so its document can be read directly.
 */
export function notchRowRect(text: string): { x: number; y: number; w: number; h: number } | null {
  const doc = frame?.contentDocument;
  if (!doc?.body || !frame) return null;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.includes(text)) continue;
    const r = n.parentElement?.getBoundingClientRect();
    if (!r || r.width === 0) continue;
    const f = frame.getBoundingClientRect();
    return { x: f.left + r.left, y: f.top + r.top, w: r.width, h: r.height };
  }
  return null;
}

export function send(m: ToDemo) {
  // While the notch warms up it ignores scenes; the page's current scene is sent when it's done.
  if (warming && m.type !== "warm") return;
  frame?.contentWindow?.postMessage(m, location.origin);
}

/** The visitor is using the notch: scenes wait until it closes, then the current one is shown. */
let inUse = false;

/** Shows a scene in the notch. `again`: replay it even if it's the current one. */
export function scene(name: Scene, again = false) {
  if (inUse) return;
  if (!again && useNotch.getState().scene === name) return;
  if (again) send({ type: "scene", name: "idle" });
  useNotch.setState({ scene: name });
  send({ type: "scene", name });
}

// ───────────────────────── who owns the notch ─────────────────────────

const wants = new Map<string, Scene>();
let owner: string | null = null;

/** Section `id` wants the notch in `name`; applied if it's the section on screen. */
export function claim(id: string, name: Scene) {
  wants.set(id, name);
  if (owner === id) scene(name);
}

/** Section `id` is now the one in the middle of the screen. */
export function own(id: string) {
  owner = id;
  const name = wants.get(id);
  if (name) scene(name);
}

/** Desktop with a mouse: the live notch. Phones and tablets get a still preview instead. */
export const canDemo = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches;

/**
 * Phones that can carry it get the live notch too, scaled to fit. Left out where it would hurt:
 * reduced motion, data saver, few CPU cores or little memory. `?notch=off` forces the still pill.
 */
export function phoneNotch() {
  if (typeof window === "undefined" || window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches) return false;
  if (location.search.includes("notch=off")) return false;
  if (location.search.includes("notch=on")) return true;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches && (nav.hardwareConcurrency ?? 8) >= 4 && (nav.deviceMemory ?? 4) >= 3 && !nav.connection?.saveData && window.innerWidth >= 340;
}

/** Is the real notch running here (desktop, or a phone that can carry it)? */
export const liveNotch = () => canDemo() || phoneNotch();

/** Re-send the scene of whatever's on screen (the frame may have loaded after it was set). */
function resend() {
  const name = owner && wants.get(owner);
  if (name) {
    useNotch.setState({ scene: "" });
    scene(name);
  }
}

function finishWarm() {
  warming = false;
  // What the warm-up did to the notch isn't the visitor's doing.
  useNotch.setState({ warmed: true, touched: false, agent: "idle", mode: "idle", rect: null });
  resend();
}

if (typeof window !== "undefined") {
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.data || e.data.from !== "island-demo") return;
    const m = e.data as FromDemo;
    if (m.type === "ready") {
      useNotch.setState({ ready: true });
      if (liveNotch()) {
        warming = true;
        frame?.contentWindow?.postMessage({ type: "warm" } satisfies ToDemo, location.origin);
        // Safety: never wait on it for long.
        setTimeout(() => !useNotch.getState().warmed && finishWarm(), 6000);
      } else resend();
    } else if (m.type === "warmed") finishWarm();
    else if (m.type === "rect") useNotch.setState({ rect: m.rect, mode: m.mode });
    else if (m.type === "mode") {
      useNotch.setState((s) => ({ mode: m.mode, touched: s.touched || m.mode !== "idle" }));
      if (inUse && m.mode === "idle") {
        inUse = false;
        resend();
      }
    } else if (m.type === "user") {
      inUse = true;
      // A tap that didn't open it (or a quick look): hand it back once it's been closed a moment.
      const check = () => {
        if (!inUse) return;
        if (useNotch.getState().mode === "idle") {
          inUse = false;
          resend();
        } else setTimeout(check, 1500);
      };
      setTimeout(check, 1500);
    }
    else if (m.type === "agent") useNotch.setState({ agent: m.step });
    else if (m.type === "download") location.href = DOWNLOAD_URL;
  });
}

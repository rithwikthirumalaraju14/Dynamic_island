/**
 * Drag real files out of the island into any app (Explorer, Teams, Gmail in the browser…).
 * Hold an item and move it: past a few pixels the OS takes over the drag, just like dragging from
 * Explorer. A drag never counts as a click.
 *
 * Things that aren't files yet are written to a temp file first: a saved link becomes a `.url`
 * shortcut, a doc a `.md` file. Only files are accepted everywhere (desktop, chat apps, mail).
 */
import { invoke } from "@tauri-apps/api/core";
import { startDrag } from "@crabnebula/tauri-plugin-drag";
import { isTauri } from "./bridge";
import { useIsland } from "../state/island";
import { showActivity } from "../state/activities";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { createElement } from "react";

const IMAGE = /\.(png|jpe?g|gif|webp|bmp|ico|avif)$/i;
let fallbackIcon: Promise<string> | null = null;
const iconFor = (path: string) => (IMAGE.test(path) ? Promise.resolve(path) : (fallbackIcon ??= invoke<string>("drag_icon_path")));

/** Write `content` to a temp file called `name` (for dragging); returns its path. */
export const dragFile = (name: string, content: string) => () => invoke<string>("make_drag_file", { name, content });
/** A saved link as a Windows `.url` shortcut. */
export const linkFile = (url: string, title?: string) => dragFile(`${(title || url.replace(/^https?:\/\//, "")).slice(0, 70)}.url`, `[InternetShortcut]\r\nURL=${withScheme(url)}\r\n`);

/** "example.com" → "https://example.com" (links copied without one still open). */
export const withScheme = (url: string) => (/^[a-z][a-z0-9+.-]*:/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);

export async function dragFiles(paths: string[]) {
  if (!isTauri || !paths.length) return;
  const island = useIsland.getState();
  // Keep the island open and tell its own drop target to ignore this drag.
  island.set({ outgoingDrag: true });
  island.hold(1);
  try {
    await startDrag({ item: paths, icon: await iconFor(paths[0]) });
  } catch {
    // Cancelled or not possible: nothing to do.
  } finally {
    useIsland.getState().hold(-1);
    useIsland.getState().set({ outgoingDrag: false });
  }
}

/** Drag plain text (it drops as text into chat boxes, editors and browsers). */
export async function dragText(text: string) {
  if (!isTauri || !text) return;
  const island = useIsland.getState();
  island.set({ outgoingDrag: true });
  island.hold(1);
  let taken = false;
  try {
    taken = await invoke<boolean>("drag_text", { text });
  } catch {
    // not possible here
  } finally {
    useIsland.getState().hold(-1);
    useIsland.getState().set({ outgoingDrag: false });
  }
  // The app under the mouse didn't take it (VS Code's panels, like Claude Code's chat, only take
  // drops with Shift held): put it on the clipboard instead and say how to paste it.
  if (!taken) {
    await writeText(text).catch(() => {});
    showActivity({
      id: "drag-fallback",
      priority: 90,
      ttl: 4200,
      width: 420,
      center: createElement("span", { className: "text-[11.5px] text-ink-2" }, createElement("b", { className: "font-semibold text-ink" }, "Copied"), " · press Ctrl+V to paste · in VS Code apps, hold Shift while dropping"),
    });
  }
}

// One drag at a time, so the press state lives here (it survives re-renders mid-press).
let start: { x: number; y: number } | null = null;
let dragged = false;

/**
 * Spread on an element to make it draggable as a file (and swallow the click that ends a drag).
 * `source` is a path, or a function that makes the file when the drag starts.
 */
export function fileDragProps(source: string | (() => Promise<string>) | { text: string } | undefined) {
  if (!source) return {};
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY };
      dragged = false;
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!start || dragged || !(e.buttons & 1)) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) {
        dragged = true;
        start = null;
        // The mouse is still down: the OS drag starts right away.
        if (typeof source === "object") void dragText(source.text);
        else void (typeof source === "string" ? Promise.resolve(source) : source()).then((p) => dragFiles([p])).catch(() => {});
      }
    },
    onPointerUp: () => {
      start = null;
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (dragged) {
        e.preventDefault();
        e.stopPropagation();
        dragged = false;
      }
    },
    draggable: false,
  };
}

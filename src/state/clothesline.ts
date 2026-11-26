/**
 * The Clothesline: screenshots (and other copied pictures) hang on a line under the closed island,
 * where you can drag them straight into a chat, copy their text, shrink or open them. It shows
 * your whole picture history from the clipboard, newest first, a few at a time; scroll or use the
 * arrows for older ones. It rolls itself back up after a few seconds (not while the cursor is on it).
 */
import { useMemo } from "react";
import { create } from "zustand";
import { useSettings } from "./settings";
import { useStash } from "./stash";

export interface LineItem {
  id: string;
  path: string;
  w: number;
  h: number;
  at: number;
}

interface LineState {
  open: boolean;
  hovered: boolean;
  /** How far back the line is scrolled (0 = the newest pictures). */
  offset: number;
  /** The picture just taken: it flies in instead of dropping. */
  fresh: string | null;
  /** Taken down from the line this session (they stay in clipboard history). */
  hidden: string[];
  /** Rolling up: the things fly back into the notch, then the line goes. */
  closing: boolean;
}

/** "Big lines" is on and the island is at the top (the side deck keeps its short line). */
export const bigLines = () => {
  const s = useSettings.getState();
  return !!s.lineBig && (s.placement ?? "top") === "top";
};
/** How long the line is (page px): normally 720, or nearly the whole screen width for big lines. */
export const lineWidth = () => (bigLines() ? Math.max(720, Math.round(window.screen.width) - 48) : 720);
/** As many as asked for, but never so many that they overlap (`minGap` page px apart). */
export const fitSlots = (n: number, W: number, minGap: number) => Math.max(2, Math.min(n, Math.floor((W - 320) / minGap) + 1));

/** Pictures on the line at once: Settings → Hanging lines (fewer on the side deck, which is shorter). */
export const lineSlots = (side: boolean) => {
  const big = bigLines() && !side;
  const n = Math.max(3, Math.min(big ? 16 : 8, useSettings.getState().clotheslineCount ?? 6));
  if (big) return fitSlots(n, lineWidth(), 120);
  return side ? Math.max(2, Math.min(5, n - 2)) : n;
};

export const useLine = create<LineState>(() => ({ open: false, hovered: false, offset: 0, fresh: null, hidden: [], closing: false }));

/** Every picture in clipboard history that isn't taken down, newest first. */
export function useLinePictures(): LineItem[] {
  const items = useStash((s) => s.items);
  const hidden = useLine((s) => s.hidden);
  return useMemo(
    () =>
      items
        .flatMap((i) => (i.kind === "clip" && i.clip.image && !hidden.includes(i.id) ? [{ id: i.id, path: i.clip.image.path, w: i.clip.image.w, h: i.clip.image.h, at: i.createdAt }] : []))
        .sort((a, b) => b.at - a.at),
    [items, hidden],
  );
}

const pictureCount = () => useStash.getState().items.filter((i) => i.kind === "clip" && i.clip.image && !useLine.getState().hidden.includes(i.id)).length;

let rollUp: ReturnType<typeof setTimeout> | undefined;

/** Roll the line up after `ms`, or as soon as the cursor leaves it after that. */
function schedule(ms: number) {
  clearTimeout(rollUp);
  rollUp = setTimeout(() => {
    if (useLine.getState().hovered) return schedule(1200);
    closeLine();
  }, ms);
}

/** A picture was just copied (its clipboard item `id`): it flies onto the line. */
export function hang(id: string, showMs: number) {
  clearTimeout(gone);
  useLine.setState({ open: true, closing: false, offset: 0, fresh: id });
  schedule(showMs);
}

/** Ctrl+Alt+H: show the line, or roll it up. Returns false when there's nothing to hang. */
export function toggleLine(showMs: number) {
  if (useLine.getState().open && !useLine.getState().closing) {
    closeLine();
    return true;
  }
  clearTimeout(gone);
  if (!pictureCount()) return false;
  useLine.setState({ open: true, closing: false, offset: 0, fresh: null });
  schedule(showMs);
  return true;
}

/** Older (+1) or newer (−1) pictures. */
export function scrollLine(by: number) {
  const pl = useSettings.getState().placement;
  const max = Math.max(0, pictureCount() - lineSlots(pl === "left" || pl === "right"));
  useLine.setState((s) => ({ offset: Math.min(max, Math.max(0, s.offset + by)), fresh: null }));
}

export function unhang(id: string) {
  useLine.setState((s) => ({ hidden: [...s.hidden, id], fresh: null }));
  if (!pictureCount()) closeLine();
}

export const setLineHovered = (hovered: boolean) => useLine.setState({ hovered });
let gone: ReturnType<typeof setTimeout> | undefined;
/** Roll the line up: the things go back into the notch first (about half a second), then the line. */
export const closeLine = () => {
  clearTimeout(rollUp);
  const st = useLine.getState();
  if (!st.open || st.closing) return;
  useLine.setState({ closing: true, fresh: null });
  clearTimeout(gone);
  gone = setTimeout(() => useLine.setState({ open: false }), 620);
};

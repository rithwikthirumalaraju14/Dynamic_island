/**
 * The clipboard line: what you copy (text, links, colours) hangs as little notes on its own line
 * under the island, below the screenshot line when both are out. Ctrl+Alt+V shows it; click a
 * note to copy it again, drag it into any app. Newest first; scroll for older ones.
 */
import { bigLines, fitSlots, lineWidth } from "./clothesline";
import { useMemo } from "react";
import { create } from "zustand";
import { useSettings } from "./settings";
import { useStash, type StashItem } from "./stash";

export interface ClipNote {
  id: string;
  kind: "text" | "link" | "color";
  text: string;
  /** Links: the site, for the card's title. */
  host?: string;
  at: number;
  pinned: boolean;
}

interface ClipLineState {
  open: boolean;
  hovered: boolean;
  offset: number;
  /** The note just copied: it drops in with a little flutter. */
  fresh: string | null;
  hidden: string[];
  /** Rolling up: the things fly back into the notch, then the line goes. */
  closing: boolean;
}

export const useClipLine = create<ClipLineState>(() => ({ open: false, hovered: false, offset: 0, fresh: null, hidden: [], closing: false }));

/** Notes on the line at once (fewer on the side deck). */
export const clipSlots = (side: boolean) => (side ? 3 : bigLines() ? fitSlots(Math.max(5, useSettings.getState().clotheslineCount ?? 6), lineWidth(), 158) : 5);

function noteOf(i: StashItem): ClipNote | null {
  if (i.kind !== "clip" || i.clip.image) return null;
  const t = i.clip.type;
  const kind = t === "url" ? "link" : t === "color" ? "color" : "text";
  let host: string | undefined;
  if (kind === "link") {
    try {
      host = new URL(/^[a-z]+:\/\//i.test(i.clip.text) ? i.clip.text : `https://${i.clip.text}`).hostname.replace(/^www\./, "");
    } catch {
      host = undefined;
    }
  }
  return { id: i.id, kind, text: i.clip.text, host, at: i.updatedAt ?? i.createdAt, pinned: i.pinned };
}

/** Everything copied that isn't a picture and isn't taken down, newest first. */
export function useClipNotes(): ClipNote[] {
  const items = useStash((s) => s.items);
  const hidden = useClipLine((s) => s.hidden);
  return useMemo(
    () =>
      items
        .flatMap((i) => {
          const n = noteOf(i);
          return n && !hidden.includes(n.id) ? [n] : [];
        })
        .sort((a, b) => b.at - a.at),
    [items, hidden],
  );
}

const noteCount = () => useStash.getState().items.filter((i) => noteOf(i) && !useClipLine.getState().hidden.includes(i.id)).length;

let rollUp: ReturnType<typeof setTimeout> | undefined;
function schedule(ms: number) {
  clearTimeout(rollUp);
  rollUp = setTimeout(() => {
    if (useClipLine.getState().hovered) return schedule(1200);
    closeClipLine();
  }, ms);
}

/** Something was just copied (Settings → Hanging lines → "Drop down when I copy"). */
export function hangClip(id: string, showMs: number) {
  clearTimeout(gone);
  useClipLine.setState({ open: true, closing: false, offset: 0, fresh: id });
  schedule(showMs);
}

/** Ctrl+Alt+V: show the clipboard line, or roll it up. False when nothing's been copied yet. */
export function toggleClipLine(showMs: number) {
  if (useClipLine.getState().open && !useClipLine.getState().closing) {
    closeClipLine();
    return true;
  }
  clearTimeout(gone);
  if (!noteCount()) return false;
  useClipLine.setState({ open: true, closing: false, offset: 0, fresh: null });
  schedule(showMs);
  return true;
}

export function scrollClipLine(by: number) {
  const pl = useSettings.getState().placement;
  const max = Math.max(0, noteCount() - clipSlots(pl === "left" || pl === "right"));
  useClipLine.setState((s) => ({ offset: Math.min(max, Math.max(0, s.offset + by)), fresh: null }));
}

export function unhangClip(id: string) {
  useClipLine.setState((s) => ({ hidden: [...s.hidden, id], fresh: null }));
  if (!noteCount()) closeClipLine();
}

export const setClipLineHovered = (hovered: boolean) => useClipLine.setState({ hovered });
let gone: ReturnType<typeof setTimeout> | undefined;
/** Roll the line up: the things go back into the notch first (about half a second), then the line. */
export const closeClipLine = () => {
  clearTimeout(rollUp);
  const st = useClipLine.getState();
  if (!st.open || st.closing) return;
  useClipLine.setState({ closing: true, fresh: null });
  clearTimeout(gone);
  gone = setTimeout(() => useClipLine.setState({ open: false }), 620);
};

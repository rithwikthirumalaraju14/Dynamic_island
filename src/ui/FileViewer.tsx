/**
 * Shows a file inside the island instead of handing it to Windows (which asks which app to use
 * for .tsx, .py and friends). Agent sessions open it on a changed file: "Changes" shows what the
 * agent did to it, "File" the whole file with line numbers.
 */
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ExternalLink, FolderOpen } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { api } from "../lib/bridge";
import { cx, formatBytes } from "../lib/util";
import { useIsland } from "../state/island";
import { Segmented, spring } from "./primitives";

interface ViewerState {
  path: string | null;
  /** The agent's edits to this file ("- old" / "+ new" lines), newest last. */
  diffs: string[];
  set: (p: Partial<Omit<ViewerState, "set">>) => void;
}
export const useFileViewer = create<ViewerState>((set) => ({ path: null, diffs: [], set: (p) => set(p) }));

export function openFileViewer(path: string, diffs: string[] = []) {
  useFileViewer.setState({ path, diffs });
}
const close = () => useFileViewer.setState({ path: null, diffs: [] });

/** Long files: show this many lines, then a "show all" button. */
const FIRST_LINES = 1500;

/** The agent's added lines (trimmed), to light them up in the file. */
function addedLines(diffs: string[]) {
  const set = new Set<string>();
  diffs.forEach((d) => d.split("\n").forEach((l) => l.startsWith("+ ") && l.slice(2).trim() && set.add(l.slice(2).trim())));
  return set;
}

function Lines({ text, added }: { text: string; added: Set<string> }) {
  const [all, setAll] = useState(false);
  const lines = useMemo(() => text.split(/\r?\n/), [text]);
  const shown = all ? lines : lines.slice(0, FIRST_LINES);
  return (
    <div>
      {added.size ? (
        // With changes to show: a row per line, the agent's additions in green.
        <div className="font-mono text-[10.5px] leading-[1.6]">
          {shown.map((l, i) => {
            const hit = added.has(l.trim());
            return (
              <div key={i} className={cx("flex", hit && "bg-good/[0.09]")}>
                <span className={cx("w-10 shrink-0 pr-3 text-right select-none", hit ? "text-good" : "text-ink-4")}>{i + 1}</span>
                <span className={cx("w-3 shrink-0 select-none", hit ? "text-good" : "text-transparent")}>+</span>
                <pre className={cx("min-w-0 flex-1 whitespace-pre", hit ? "text-good" : "text-ink-2")}>{l || " "}</pre>
              </div>
            );
          })}
        </div>
      ) : (
        // Two <pre>s (numbers, text) instead of a node per line: cheap even for big files.
        <div className="flex font-mono text-[10.5px] leading-[1.6]">
          <pre className="shrink-0 pr-3 text-right text-ink-4 select-none">{shown.map((_, i) => i + 1).join("\n")}</pre>
          <pre className="min-w-0 flex-1 overflow-x-auto text-ink-2">{shown.join("\n")}</pre>
        </div>
      )}
      {!all && lines.length > FIRST_LINES && (
        <button onClick={() => setAll(true)} className="mx-auto mt-2 block rounded-full bg-white/8 px-3 py-1 text-[11px] text-ink-2 hover:bg-white/12">
          Show all {lines.length.toLocaleString()} lines
        </button>
      )}
    </div>
  );
}

function Changes({ diffs }: { diffs: string[] }) {
  return (
    <div className="space-y-2">
      {diffs.map((d, n) => (
        <pre key={n} className="overflow-x-auto rounded-lg bg-black/40 px-2.5 py-1.5 font-mono text-[10.5px] leading-[1.6] ring-1 ring-white/6">
          {d.split("\n").map((l, i) => (
            <div key={i} className={cx("whitespace-pre", l.startsWith("+ ") ? "bg-good/[0.08] text-good" : l.startsWith("- ") ? "bg-bad/[0.08] text-bad/90" : "text-ink-4")}>
              {l}
            </div>
          ))}
        </pre>
      ))}
    </div>
  );
}

function Viewer({ path, diffs }: { path: string; diffs: string[] }) {
  const [file, setFile] = useState<{ text: string; size: number; truncated: boolean; binary: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<"changes" | "file">(diffs.length ? "changes" : "file");
  useEffect(() => {
    let live = true;
    setFile(null);
    setErr(null);
    api.readTextFile(path).then(
      (f) => live && setFile(f),
      (e) => live && setErr(String(e)),
    );
    return () => {
      live = false;
    };
  }, [path]);
  // Keep the island open while reading, and let Esc close just the viewer.
  useEffect(() => {
    useIsland.getState().hold(1);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      useIsland.getState().hold(-1);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);
  const added = useMemo(() => addedLines(diffs), [diffs]);
  const plus = diffs.reduce((n, d) => n + d.split("\n").filter((l) => l.startsWith("+ ")).length, 0);
  const minus = diffs.reduce((n, d) => n + d.split("\n").filter((l) => l.startsWith("- ")).length, 0);
  const name = path.split(/[\\/]/).pop() ?? path;
  const folder = path.slice(0, path.length - name.length).replace(/[\\/]$/, "");
  const btn = "flex h-7 items-center gap-1 rounded-full bg-white/7 px-2.5 text-[11px] font-medium text-ink-2 hover:bg-white/12 hover:text-ink";
  return (
    <motion.div initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={spring} className="absolute inset-0 z-40 flex flex-col bg-island px-5 pb-4">
      <div className="flex items-center gap-1.5 py-2">
        <button onClick={close} className="flex h-7 shrink-0 items-center gap-1 rounded-full pr-2.5 pl-1.5 text-[11.5px] font-medium text-ink-3 hover:bg-white/8 hover:text-ink">
          <ChevronLeft size={14} /> Back
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[12.5px] font-semibold">{name}</span>
            {plus > 0 && <span className="tabular text-[10.5px] font-semibold text-good">+{plus}</span>}
            {minus > 0 && <span className="tabular text-[10.5px] font-semibold text-bad">−{minus}</span>}
          </div>
          <div className="truncate text-[10px] text-ink-4" title={path}>
            {folder}
            {file && ` · ${formatBytes(file.size)}`}
          </div>
        </div>
        {diffs.length > 0 && (
          <Segmented id="viewer-tab" value={view} onChange={setView} options={[{ value: "changes", label: `Changes ${diffs.length}` }, { value: "file", label: "File" }]} />
        )}
        <button onClick={() => void api.openPath(path)} className={btn} title="Open in its usual app">
          <ExternalLink size={11} /> Open
        </button>
        <button onClick={() => void api.revealPath(path)} className={btn} title="Show in folder">
          <FolderOpen size={11} />
        </button>
      </div>
      <div className="scroll min-h-0 flex-1 rounded-xl bg-black/30 p-2.5 ring-1 ring-white/6">
        {view === "changes" && diffs.length ? (
          <Changes diffs={diffs} />
        ) : err ? (
          <div className="p-4 text-center text-[11.5px] text-ink-3">Couldn't open this file: {err}</div>
        ) : !file ? (
          <div className="p-4 text-center text-[11.5px] text-ink-4">Loading…</div>
        ) : file.binary ? (
          <div className="p-4 text-center text-[11.5px] text-ink-3">This isn't a text file. Use Open to view it in its app.</div>
        ) : (
          <>
            <Lines text={file.text} added={added} />
            {file.truncated && <div className="mt-2 text-center text-[10.5px] text-ink-4">Showing the first 512 KB · Open to see the rest</div>}
          </>
        )}
      </div>
    </motion.div>
  );
}

/** Mounted once inside the expanded island. */
export function FileViewerLayer() {
  const { path, diffs } = useFileViewer();
  const expanded = useIsland((s) => s.mode === "expanded");
  useEffect(() => {
    if (!expanded) close();
  }, [expanded]);
  return <AnimatePresence>{path && <Viewer key={path} path={path} diffs={diffs} />}</AnimatePresence>;
}

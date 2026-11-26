/**
 * Tools tab: Files (a tray for the files you drop or pick, with what can be done to them), Phone and
 * Colours. Also the live cards on the pill: the pet at work while a job runs, then what came of it.
 */
import { SubTabs } from "../../ui/SubTabs";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { AnimatePresence, motion } from "motion/react";
import { Check, FolderOpen, Hammer, Palette, RotateCcw, Smartphone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, isTauri, type WorkshopProbe } from "../../lib/bridge";
import { play } from "../../lib/sound";
import { cx } from "../../lib/util";
import { PetSvg } from "../../pet/PetSvg";
import { showActivity } from "../../state/activities";
import { paletteOf, react, usePet } from "../../state/pet";
import { useStash } from "../../state/stash";
import { toast } from "../../state/toast";
import { addPicked, jobPct, kb, runJob, undoRecord, useWorkshop, type Choice, type FanAction, type WorkshopRecord } from "../../state/workshop";
import type { IslandModule } from "../types";
import { useIsland } from "../../state/island";
import { sharePhone } from "../../state/phone";
import { useSettings } from "../../state/settings";
import { ColorTool } from "./ColorTool";
import { PhoneTool } from "./PhoneTool";
import { FilesTool } from "./FilesTool";

const name = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** "Shrink photo.png", "Convert 3 pictures to PNG", "Merge 2 PDFs"… */
function jobLabel(action: FanAction, choice: Choice, files: WorkshopProbe[]) {
  const what = files.length === 0 ? (choice.options.text ?? "page").replace(/^https?:\/\//, "").split("/")[0] : files.length === 1 ? files[0].name : `${files.length} ${files.every((f) => f.kind === "pdf") ? "PDFs" : files.every((f) => f.kind === "video") ? "videos" : files.every((f) => f.kind === "image") ? "pictures" : "files"}`;
  switch (action.id) {
    case "convert":
      return choice.id === "text" ? `Text from ${what}` : `${what} → ${choice.label}`;
    case "text":
      return `Reading ${what}`;
    case "qr":
      return `QR in ${what}`;
    case "pdf":
      return `${what} → PDF`;
    case "video":
      return choice.id === "audio" ? `Sound from ${what}` : `${what} → ${choice.label}`;
    case "edit":
    case "pages":
      return `${choice.label.replace("…", "")} · ${what}`;
    default:
      return `${action.label} ${what}`;
  }
}

/** Runs a Workshop job with the pet at work, then shows what came of it on the pill. */
export async function startJob(action: FanAction, choice: Choice, files: WorkshopProbe[]) {
  if (action.id === "stash") {
    const n = await useStash.getState().addFiles(files.map((f) => f.path));
    toast(n ? `Kept ${n} file${n > 1 ? "s" : ""} in Library` : "Already in your Library");
    return;
  }
  // Needs a page range, a password or some text first: the Workshop asks, then runs it.
  if (choice.ask) {
    useWorkshop.setState({ ask: { action, choice, files } });
    useIsland.getState().expand("workshop", "files", true);
    return;
  }
  if (action.id === "phone") {
    await sharePhone(files);
    useIsland.getState().expand("workshop", "phone", true);
    return;
  }
  const label = jobLabel(action, choice, files);
  react("work", 120_000);
  play("tick");
  useWorkshop.setState({ outcome: null });
  try {
    const rec = await runJob(choice, files, label);
    if (!rec) return;
    useWorkshop.setState({ outcome: { label, rec, error: null } });
    finished(rec);
  } catch (e) {
    useWorkshop.setState({ outcome: { label, rec: null, error: String(e) } });
    elsewhere(`Couldn't do that · ${label}`, false);
    react("sad", 2400, "Hmm…");
    play("error");
    showActivity({ id: "workshop-result", priority: 93, ttl: 7000, width: 400, opens: "workshop", left: <Badge ok={false} />, center: <Lines title="Couldn't do that" sub={String(e)} /> });
  }
}

/** The island is open on another tab: the pill's card won't be seen, so say it here too. */
function elsewhere(text: string, ok: boolean) {
  const s = useIsland.getState();
  if (s.mode !== "expanded" || (s.active === "workshop" && !s.settingsOpen)) return;
  toast(text, { label: "Open", run: () => s.expand("workshop", "files") }, ok ? "good" : "bad");
}

function finished(rec: WorkshopRecord) {
  const r = rec.result;
  const prefs = useWorkshop.getState();
  if (r.text) {
    if (isTauri) void writeText(r.text);
    else void navigator.clipboard?.writeText(r.text).catch(() => {});
  }
  const ok = r.outputs.length > 0 || !!r.text;
  if (!ok) {
    react("sad", 2200, r.note ? undefined : "Hmm…");
    showActivity({
      id: "workshop-result",
      priority: 93,
      ttl: 7000,
      width: 400,
      opens: "workshop",
      left: <Badge ok={false} />,
      center: <Lines title={r.note ?? "Nothing came out"} sub={r.skipped[0]?.[1] ?? rec.label} />,
    });
    play("error");
    elsewhere(`${r.note ?? "Nothing came out"} · ${rec.label}`, false);
    return;
  }
  elsewhere(`Done · ${rec.label}`, true);
  react("proud", 2600, "Done!");
  play("success");
  const saved = r.before > 0 && r.after < r.before ? Math.round((1 - r.after / r.before) * 100) : 0;
  const title = r.text
    ? rec.result.text && rec.label.startsWith("QR") ? "QR copied" : `Text copied · ${r.text.split(/\s+/).filter(Boolean).length} words`
    : saved > 0
      ? `${kb(r.before)} → ${kb(r.after)} · −${saved}%`
      : r.outputs.length === 1
        ? name(r.outputs[0].path)
        : `${r.outputs.length} files made`;
  const sub = r.text ? r.text.split("\n")[0].slice(0, 60) : r.skipped.length ? `${r.skipped.length} couldn't be done` : rec.label;
  showActivity({
    id: "workshop-result",
    priority: 93,
    ttl: prefs.resultMs,
    width: 420,
    opens: "workshop",
    left: <Badge ok />,
    center: <Lines title={title} sub={sub} />,
    right: r.outputs.length ? <ResultButtons rec={rec} /> : undefined,
  });
  if (prefs.revealWhenDone && r.outputs[0]) void api.revealPath(r.outputs[0].path);
}

function Badge({ ok }: { ok: boolean }) {
  return (
    <motion.span initial={{ scale: 0.3, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 520, damping: 16 }} className={cx("grid h-6 w-6 place-items-center rounded-full", ok ? "bg-good text-black" : "bg-bad text-white")}>
      {ok ? <Check size={14} strokeWidth={3} /> : <X size={14} strokeWidth={3} />}
    </motion.span>
  );
}

function Lines({ title, sub }: { title: string; sub: string }) {
  return (
    <span className="flex min-w-0 flex-col items-center text-center leading-tight">
      <span className="max-w-full truncate text-[12px] font-semibold text-ink">{title}</span>
      <span className="max-w-full truncate text-[10.5px] text-ink-3">{sub}</span>
    </span>
  );
}

function ResultButtons({ rec }: { rec: WorkshopRecord }) {
  const first = rec.result.outputs[0]?.path;
  const chip = "flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10.5px] font-semibold text-ink hover:bg-white/20";
  return (
    <span className="flex items-center gap-1">
      <button
        className={chip}
        title="Show in folder"
        onClick={(e) => {
          e.stopPropagation();
          if (first) void api.revealPath(first);
        }}
      >
        <FolderOpen size={11} /> Show
      </button>
      <button
        className={chip}
        title="Undo (moves the result to the Recycle Bin)"
        onClick={(e) => {
          e.stopPropagation();
          void undoRecord(rec).then(() => toast("Undone · in the Recycle Bin"));
        }}
      >
        <RotateCcw size={11} />
      </button>
    </span>
  );
}

/** The pill while a job runs: the pet, head down at work, and how far along it is. */
function useWorkshopActivity() {
  const job = useWorkshop((s) => s.job);
  const pet = usePet();
  if (!job) return null;
  const pct = jobPct(job);
  return {
    priority: 92,
    width: 360,
    opens: "workshop",
    left: (
      <span className="relative h-6 w-7">
        <PetSvg kind={pet.kind} pose="work" palette={paletteOf(pet.kind, pet.palette)} accessory="none" variant="head" look={{ x: 0, y: 0.8 }} />
        <motion.span className="absolute -right-1.5 -bottom-1 text-[var(--accent)]" animate={{ rotate: [0, -35, 0] }} transition={{ duration: 0.55, repeat: Infinity, ease: "easeInOut" }} style={{ originX: 0.2, originY: 0.8 }}>
          <Hammer size={11} strokeWidth={2.6} />
        </motion.span>
      </span>
    ),
    center: (
      <span className="flex w-full min-w-0 flex-col items-center gap-1 leading-tight">
        <span className="max-w-full truncate text-[11.5px] font-semibold text-ink">{job.label}</span>
        <span className="h-[3px] w-40 overflow-hidden rounded-full bg-white/10">
          {/* Moves on its own while a single file is being worked on, then jumps with real progress. */}
          {pct != null ? (
            <motion.span className="block h-full rounded-full bg-[var(--accent)]" animate={{ width: `${Math.max(4, pct * 100)}%` }} transition={{ duration: 0.3 }} />
          ) : (
            <motion.span className="block h-full w-1/3 rounded-full bg-[var(--accent)]" animate={{ x: ["-100%", "320%"] }} transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }} />
          )}
        </span>
      </span>
    ),
    right: pct != null ? <span className="tabular text-[11px] font-semibold text-ink-3">{Math.round(pct * 100)}%</span> : undefined,
  };
}

/** "Clear", then "Clear the list?" for a moment: a second click does it. */
export function ClearButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(t);
  }, [sure]);
  return (
    <button
      onClick={() => (sure ? (setSure(false), onConfirm()) : setSure(true))}
      className={cx("rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition-colors", sure ? "bg-[#ff6b6b]/20 text-[#ff9b9b]" : "text-ink-4 hover:bg-white/10 hover:text-ink-2")}
    >
      {sure ? confirm : label}
    </button>
  );
}

type Tool = "files" | "phone" | "colors";
const TOOLS: { id: Tool; label: string; icon: typeof Hammer; View: () => React.JSX.Element }[] = [
  { id: "files", label: "Files", icon: Hammer, View: FilesTool },
  { id: "phone", label: "Phone", icon: Smartphone, View: PhoneTool },
  { id: "colors", label: "Colours", icon: Palette, View: ColorTool },
];

/** The Workshop: a row of tools; other parts of the app can open one (`expand("workshop", "phone")`). */
function WorkshopView() {
  const route = useIsland((s) => s.route);
  const nonce = useIsland((s) => s.routeNonce);
  // Colours is an extra: its tab shows only if you turn it on (Settings → Tools).
  const colours = useSettings((s) => !!s.toolsColours);
  const tools = TOOLS.filter((t) => t.id !== "colors" || colours);
  const [picked, setTool] = useState<Tool>(() => (TOOLS.some((t) => t.id === route) ? (route as Tool) : "files"));
  const tool = tools.some((t) => t.id === picked) ? picked : "files";
  useEffect(() => {
    if (TOOLS.some((t) => t.id === route)) setTool(route as Tool);
  }, [route, nonce]);
  // Files from Explorer's "Open in My Island Workshop" (or dropped on the side deck). Several
  // selected in Explorer arrive one by one within a moment, so a burst adds up; a new pick
  // a while later starts over.
  const inbox = useWorkshop((s) => s.inbox);
  const lastInbox = useRef(0);
  useEffect(() => {
    if (!inbox.length) return;
    const burst = Date.now() - lastInbox.current < 2500;
    lastInbox.current = Date.now();
    if (!burst && !useWorkshop.getState().job) useWorkshop.setState({ picked: [] });
    addPicked(inbox);
    useWorkshop.setState({ inbox: [] });
    setTool("files");
  }, [inbox]);
  const T = TOOLS.find((t) => t.id === tool)!;
  return (
    // The same switcher as every other tab's (it sits where theirs does, above the view).
    <div className="flex h-full min-h-0 flex-col gap-1">
      <div className="-mt-[3px] shrink-0">
        <SubTabs layoutId="workshop-tool" value={tool} onChange={setTool} tabs={tools.map((t) => ({ id: t.id, label: t.label, icon: t.icon }))} />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tool} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }} className="min-h-0 flex-1">
          <T.View />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export const workshopModule: IslandModule = {
  id: "workshop",
  title: "Workshop",
  icon: Hammer,
  size: { w: 640, h: 440 },
  View: WorkshopView,
  useActivity: useWorkshopActivity,
  description: "Shrink, convert, merge and split pictures and PDFs, send files to your phone and pick colours, all on this PC.",
};

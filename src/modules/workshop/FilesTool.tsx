/**
 * Tools → Files: the tray for files you picked, dropped or sent from Explorer. Each file shows as a
 * tile you can take out again; below them, what can be done with them as cards with a line on
 * what each does and its choices. While a job runs it shows live here (and on the notch if you
 * leave), then what came of it.
 */
import { convertFileSrc } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { AnimatePresence, motion } from "motion/react";
import { Archive, Check, ChevronDown, ExternalLink, File, FileSpreadsheet, FileText, Film, FolderOpen, Globe, Image as ImageIcon, Lock, Plus, RotateCcw, Upload, X, type LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { ACTION_ICONS } from "../../island/WorkshopFan";
import { api, isTauri, type WorkshopProbe } from "../../lib/bridge";
import { cx } from "../../lib/util";
import { PetSvg } from "../../pet/PetSvg";
import { useIsland } from "../../state/island";
import { paletteOf, usePet } from "../../state/pet";
import { useStash } from "../../state/stash";
import { toast } from "../../state/toast";
import { addPicked, allActionsFor, FAN_ACTIONS, jobPct, kb, undoRecord, useWorkshop, type WorkshopRecord } from "../../state/workshop";
import { AskCard } from "./AskCard";
import { ClearButton, startJob } from "./index";

const KIND: Record<WorkshopProbe["kind"], { icon: LucideIcon; color: string; one: string; many: string }> = {
  image: { icon: ImageIcon, color: "#5ac8fa", one: "picture", many: "pictures" },
  pdf: { icon: FileText, color: "#ff6b6b", one: "PDF", many: "PDFs" },
  video: { icon: Film, color: "#b18cff", one: "video", many: "videos" },
  office: { icon: FileSpreadsheet, color: "#3fe0b0", one: "document", many: "documents" },
  web: { icon: Globe, color: "#ffc24a", one: "web page", many: "web pages" },
  other: { icon: File, color: "#9a9aab", one: "file", many: "files" },
};
const count = (n: number, k: WorkshopProbe["kind"]) => `${n} ${n === 1 ? KIND[k].one : KIND[k].many}`;
/** Pictures the WebView can show as a thumbnail (HEIC and friends get an icon). */
const SHOWABLE = new Set(["jpg", "jpeg", "png", "webp", "gif", "bmp", "avif"]);

const EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif", "bmp", "tif", "tiff", "heic", "heif", "avif", "pdf", "doc", "docx", "rtf", "odt", "txt", "xls", "xlsx", "csv", "ods", "ppt", "pptx", "odp", "html", "htm", "mp4", "mov", "m4v", "avi", "wmv", "mkv", "webm"];

export async function chooseFiles() {
  const sel = await openDialog({ multiple: true, filters: [{ name: "Pictures, PDFs, documents, videos", extensions: EXTENSIONS }, { name: "All files", extensions: ["*"] }] }).catch(() => null);
  const paths = Array.isArray(sel) ? sel : sel ? [sel] : [];
  if (paths.length) addPicked(await api.workshopProbe(paths));
}

export function FilesTool() {
  const picked = useWorkshop((s) => s.picked);
  const job = useWorkshop((s) => s.job);
  const ask = useWorkshop((s) => !!s.ask);
  const outcome = useWorkshop((s) => s.outcome);
  const dragging = useIsland((s) => s.dragging && s.dragKind === "files");

  return (
    <div className="scroll relative flex h-full flex-col gap-3 px-0.5 pt-0.5 pr-1 pb-2">
      <AnimatePresence initial={false}>
        {ask && <AskCard key="ask" />}
        {job && <JobCard key="job" job={job} />}
        {!job && outcome && <OutcomeCard key={outcome.rec?.id ?? "err"} o={outcome} />}
      </AnimatePresence>
      {picked.length ? <Tray /> : <DropZone hot={dragging} />}
      {!picked.length && <LinkRow />}
      <Recent />
      {/* Files dragged over the open panel land in the tray. */}
      <AnimatePresence>
        {dragging && picked.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-[var(--accent)]/70 bg-[#0b0b10]/80 backdrop-blur-sm"
          >
            <span className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <Plus size={16} /> Drop to add them
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DropZone({ hot }: { hot: boolean }) {
  return (
    <motion.button
      onClick={() => void chooseFiles()}
      animate={{ scale: hot ? 1.015 : 1 }}
      className={cx(
        "flex shrink-0 flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors",
        hot ? "border-[var(--accent)] bg-[var(--accent)]/10" : "border-white/10 bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.04]",
      )}
    >
      <motion.span animate={hot ? { y: [0, -4, 0] } : { y: 0 }} transition={{ duration: 0.9, repeat: hot ? Infinity : 0 }} className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--accent)]/20 text-[var(--accent-ink)]">
        <Upload size={20} />
      </motion.span>
      <span className="text-[13px] font-semibold text-ink">{hot ? "Drop them here" : "Drop files here, or click to choose"}</span>
      <span className="flex flex-wrap justify-center gap-1">
        {(["image", "pdf", "office", "video"] as const).map((k) => {
          const K = KIND[k];
          return (
            <span key={k} className="flex items-center gap-1 rounded-full bg-white/[0.05] px-2 py-0.5 text-[10.5px] text-ink-3">
              <K.icon size={10} style={{ color: K.color }} /> {k === "image" ? "Pictures" : k === "pdf" ? "PDFs" : k === "office" ? "Word, Excel, PowerPoint" : "Videos"}
            </span>
          );
        })}
      </span>
      <span className="text-[10.5px] text-ink-4">Everything happens on this PC. Nothing is uploaded.</span>
    </motion.button>
  );
}

function Thumb({ f }: { f: WorkshopProbe }) {
  const [broken, setBroken] = useState(false);
  const K = KIND[f.kind];
  if (f.kind === "image" && SHOWABLE.has(f.ext.toLowerCase()) && !broken)
    return <img src={isTauri ? convertFileSrc(f.path) : f.path} onError={() => setBroken(true)} draggable={false} className="h-full w-full object-cover" />;
  return (
    <span className="flex h-full w-full flex-col items-center justify-center gap-0.5" style={{ background: `${K.color}1f`, color: K.color }}>
      <K.icon size={20} />
      <span className="text-[9px] font-bold tracking-wide uppercase opacity-80">{f.ext || K.one}</span>
    </span>
  );
}

function Tray() {
  const picked = useWorkshop((s) => s.picked);
  const job = useWorkshop((s) => s.job);
  // Mixed kinds (pictures and PDFs…): you work on one kind at a time.
  const groups = useMemo(() => {
    const m = new Map<WorkshopProbe["kind"], WorkshopProbe[]>();
    for (const f of picked) m.set(f.kind, [...(m.get(f.kind) ?? []), f]);
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [picked]);
  const [kind, setKind] = useState<WorkshopProbe["kind"] | null>(null);
  const active = groups.length > 1 ? (groups.find((g) => g[0] === kind) ?? groups[0]) : null;
  const files = active ? active[1] : picked;
  const actions = allActionsFor(files);
  const remove = (path: string) => useWorkshop.setState((s) => ({ picked: s.picked.filter((p) => p.path !== path) }));
  const total = picked.reduce((a, f) => a + f.bytes, 0);

  return (
    <div className="flex shrink-0 flex-col gap-2.5">
      <div className="flex items-center gap-2 px-0.5">
        <span className="text-[12.5px] font-semibold text-ink">{groups.length === 1 ? count(picked.length, picked[0].kind) : `${picked.length} files`}</span>
        <span className="tabular text-[11px] text-ink-3">{kb(total)}</span>
        <span className="flex-1" />
        <button
          title="Keep them in Library"
          onClick={() => void useStash.getState().addFiles(picked.map((f) => f.path)).then((n) => toast(n ? `Kept ${n} in Library` : "Already in your Library"))}
          className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold text-ink-3 hover:bg-white/10 hover:text-ink-2"
        >
          <Archive size={11} /> Library
        </button>
        <button onClick={() => useWorkshop.setState({ picked: [] })} className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold text-ink-3 hover:bg-white/10 hover:text-ink-2">
          Clear
        </button>
      </div>

      {/* the files */}
      <div className="scroll-x -mt-1 flex gap-2 overflow-x-auto px-1 pt-2 pb-1">
        <AnimatePresence initial={false}>
          {picked.map((f) => {
            const dim = active && f.kind !== active[0];
            return (
              <motion.div
                layout
                key={f.path}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: dim ? 0.35 : 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                title={`${f.name} · ${kb(f.bytes)}${f.pages ? ` · ${f.pages} page${f.pages === 1 ? "" : "s"}` : ""}`}
                className="group relative w-[86px] shrink-0"
              >
                <div className="relative h-[66px] overflow-hidden rounded-xl bg-white/[0.05] ring-1 ring-white/[0.08]">
                  <Thumb f={f} />
                  {f.locked && (
                    <span title="Needs its password" className="absolute bottom-1 left-1 grid h-4 w-4 place-items-center rounded-full bg-black/70 text-[#ffc24a]">
                      <Lock size={9} />
                    </span>
                  )}
                  {f.pages ? <span className="tabular absolute right-1 bottom-1 rounded-full bg-black/70 px-1.5 text-[9px] font-semibold text-ink-2">{f.pages} p</span> : null}
                </div>
                <button
                  title="Take it out"
                  onClick={() => remove(f.path)}
                  className="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full bg-[#2a2a35] text-ink-2 opacity-0 shadow ring-1 ring-black/40 transition-opacity group-hover:opacity-100 hover:bg-[#3a3a48] hover:text-ink"
                >
                  <X size={11} strokeWidth={2.6} />
                </button>
                <div className="mt-1 truncate text-[10.5px] text-ink-2">{f.name}</div>
                <div className="tabular text-[9.5px] text-ink-4">{kb(f.bytes)}</div>
              </motion.div>
            );
          })}
        </AnimatePresence>
        <button onClick={() => void chooseFiles()} className="flex h-[66px] w-[66px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-white/15 text-ink-3 hover:border-white/30 hover:text-ink-2">
          <Plus size={16} />
          <span className="text-[10px] font-semibold">Add</span>
        </button>
      </div>

      {/* mixed kinds: one kind at a time */}
      {active && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white/[0.035] px-2.5 py-1.5">
          <span className="text-[11px] text-ink-3">Work on</span>
          {groups.map(([k, list]) => {
            const K = KIND[k];
            const on = k === active[0];
            return (
              <button
                key={k}
                onClick={() => setKind(k)}
                className={cx("flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors", on ? "bg-white/12 text-ink" : "text-ink-3 hover:bg-white/[0.06] hover:text-ink-2")}
              >
                <K.icon size={11} style={{ color: K.color }} /> {count(list.length, k)}
              </button>
            );
          })}
        </div>
      )}

      {/* what can be done */}
      {actions.length ? (
        <div className="grid grid-cols-2 gap-2">
          {actions.map((a) => (
            <ActionCard key={a.id} id={a.id} files={files} disabled={!!job} />
          ))}
        </div>
      ) : (
        <div className="rounded-xl bg-white/[0.035] px-3 py-2.5 text-[11.5px] text-ink-3">Nothing to do with {files.length === 1 ? "this file" : "these files"} here. You can still keep them in Library or send them to your phone.</div>
      )}
    </div>
  );
}

function ActionCard({ id, files, disabled }: { id: keyof typeof FAN_ACTIONS; files: WorkshopProbe[]; disabled: boolean }) {
  const a = FAN_ACTIONS[id];
  const Icon = ACTION_ICONS[id];
  const choices = a.choices(files, useWorkshop.getState());
  const [more, setMore] = useState(false);
  const run = (i: number) => {
    void startJob(a, choices[i], files);
    // The files stay for a phone share (that's a different screen); otherwise the tray empties.
    if (a.id !== "phone") useWorkshop.setState((s) => ({ picked: s.picked.filter((p) => !files.includes(p)) }));
  };
  const shown = more ? choices : choices.slice(0, 3);
  const single = choices.length === 1;
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={cx("flex flex-col gap-2 rounded-2xl bg-white/[0.04] p-2.5 ring-1 ring-white/[0.06] transition-colors", single && !disabled && "cursor-pointer hover:bg-white/[0.07]", disabled && "opacity-50")}
      onClick={single && !disabled ? () => run(0) : undefined}
    >
      <div className="flex items-start gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--accent)]/18 text-[var(--accent-ink)]">
          <Icon size={14} />
        </span>
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-ink">{a.label}</div>
          <div className="text-[10.5px] leading-snug text-ink-3">{a.description}</div>
        </div>
      </div>
      {!single && (
        <div className="flex flex-wrap gap-1">
          {shown.map((c, i) => (
            <button
              key={c.id}
              disabled={disabled}
              title={c.hint}
              onClick={() => run(i)}
              className={cx("rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed", i === 0 ? "bg-ink text-black hover:bg-white" : "bg-white/[0.07] text-ink-2 hover:bg-white/14 hover:text-ink")}
            >
              {c.label}
            </button>
          ))}
          {choices.length > 3 && !more && (
            <button onClick={() => setMore(true)} className="flex items-center gap-0.5 rounded-full px-2 py-1 text-[11px] font-semibold text-ink-3 hover:text-ink-2">
              +{choices.length - 3} <ChevronDown size={11} />
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
}

/** The job running now: the pet at work, the file, a live bar. */
function JobCard({ job }: { job: NonNullable<ReturnType<typeof useWorkshop.getState>["job"]> }) {
  const pet = usePet();
  const p = jobPct(job);
  return (
    <motion.div layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="flex shrink-0 items-center gap-3 rounded-2xl bg-[var(--accent)]/[0.1] p-3 ring-1 ring-[var(--accent)]/25">
      <span className="relative h-9 w-10 shrink-0">
        <PetSvg kind={pet.kind} pose="work" palette={paletteOf(pet.kind, pet.palette)} accessory="none" variant="head" look={{ x: 0, y: 0.8 }} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[12.5px] font-semibold text-ink">{job.label}</span>
          <span className="flex-1" />
          <span className="tabular shrink-0 text-[11.5px] font-semibold text-[var(--accent-ink)]">
            {p != null ? `${Math.round(p * 100)}%` : "Working…"}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
          {p != null ? (
            <motion.div className="h-full rounded-full bg-[var(--accent)]" initial={false} animate={{ width: `${Math.max(3, p * 100)}%` }} transition={{ type: "tween", duration: 0.3 }} />
          ) : (
            <motion.div className="h-full w-1/3 rounded-full bg-[var(--accent)]" animate={{ x: ["-100%", "320%"] }} transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }} />
          )}
        </div>
        <div className="mt-1 truncate text-[10.5px] text-ink-3">
          {job.total > 1 ? `${job.file} · ${Math.min(Math.floor(job.done) + 1, job.total)} of ${job.total}` : job.file}
          {" · "}keeps going if you close the island
        </div>
      </div>
    </motion.div>
  );
}

/** What came of the last job: sizes, and Show / Open / Undo. */
function OutcomeCard({ o }: { o: NonNullable<ReturnType<typeof useWorkshop.getState>["outcome"]> }) {
  const rec = o.rec;
  const dismiss = () => useWorkshop.setState({ outcome: null });
  const r = rec?.result;
  const ok = !!r && (r.outputs.length > 0 || !!r.text);
  const saved = r && r.before > 0 && r.after < r.before ? Math.round((1 - r.after / r.before) * 100) : 0;
  const first = r?.outputs[0]?.path;
  const title = !ok
    ? (o.error ?? r?.note ?? "Nothing came out")
    : r!.text
      ? "Copied the text"
      : saved > 0
        ? `${kb(r!.before)} → ${kb(r!.after)}`
        : r!.outputs.length === 1
          ? first!.split(/[\\/]/).pop()!
          : `${r!.outputs.length} files made`;
  const btn = "flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-white/18";
  return (
    <motion.div layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className={cx("flex shrink-0 items-center gap-3 rounded-2xl p-3 ring-1", ok ? "bg-[#3fe0b0]/[0.08] ring-[#3fe0b0]/25" : "bg-[#ff6b6b]/[0.08] ring-[#ff6b6b]/25")}>
      <motion.span initial={{ scale: 0.3, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 520, damping: 16 }} className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-full", ok ? "bg-good text-black" : "bg-bad text-white")}>
        {ok ? <Check size={16} strokeWidth={3} /> : <X size={16} strokeWidth={3} />}
      </motion.span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[12.5px] font-semibold text-ink">{title}</span>
          {saved > 0 && <span className="shrink-0 rounded-full bg-[#3fe0b0]/20 px-1.5 text-[10.5px] font-bold text-[#3fe0b0]">−{saved}%</span>}
        </div>
        <div className="truncate text-[10.5px] text-ink-3">{ok && r!.text ? r!.text.split("\n")[0] : r?.skipped.length ? `${o.label} · ${r.skipped.length} couldn't be done` : o.label}</div>
      </div>
      {ok && first && !rec!.undone && (
        <>
          <button className={btn} onClick={() => void api.revealPath(first)}>
            <FolderOpen size={11} /> Show
          </button>
          <button className={btn} onClick={() => void api.openPath(first)}>
            <ExternalLink size={11} /> Open
          </button>
          <button title="Undo: the result goes to the Recycle Bin" className={btn} onClick={() => void undoRecord(rec!).then(dismiss)}>
            <RotateCcw size={11} />
          </button>
        </>
      )}
      <button title="Close" onClick={dismiss} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-ink-4 hover:bg-white/10 hover:text-ink-2">
        <X size={12} />
      </button>
    </motion.div>
  );
}

function LinkRow() {
  const [link, setLink] = useState("");
  const job = useWorkshop((s) => !!s.job);
  const save = () => {
    const url = link.trim();
    if (!url) return;
    setLink("");
    void startJob(FAN_ACTIONS.convert, { id: "pdf", label: "PDF", action: "web.pdf", options: { text: url } }, []);
  };
  return (
    <div className="flex shrink-0 items-center gap-2 rounded-2xl bg-white/[0.035] py-1.5 pr-1.5 pl-3 ring-1 ring-white/[0.05]">
      <Globe size={14} className="shrink-0 text-ink-3" />
      <input
        value={link}
        onChange={(e) => setLink(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && save()}
        placeholder="Or paste a link to save the web page as a PDF"
        className="min-w-0 flex-1 bg-transparent text-[12px] text-ink outline-none placeholder:text-ink-4"
      />
      <button disabled={!link.trim() || job} onClick={save} className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-ink transition-colors hover:bg-white/16 disabled:opacity-35">
        Save as PDF
      </button>
    </div>
  );
}

function Recent() {
  const recent = useWorkshop((s) => s.recent);
  const [all, setAll] = useState(false);
  if (!recent.length) return null;
  const list = all ? recent : recent.slice(0, 4);
  return (
    <div className="shrink-0 space-y-0.5">
      <div className="flex items-center justify-between px-1">
        <span className="text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">Recent</span>
        <ClearButton label="Clear" confirm="Clear the list?" onConfirm={() => useWorkshop.setState({ recent: [] })} />
      </div>
      {list.map((r) => (
        <RecentRow key={r.id} r={r} />
      ))}
      {recent.length > 4 && (
        <button onClick={() => setAll(!all)} className="px-1 text-[10.5px] font-semibold text-ink-3 hover:text-ink-2">
          {all ? "Show less" : `Show all ${recent.length}`}
        </button>
      )}
    </div>
  );
}

function RecentRow({ r }: { r: WorkshopRecord }) {
  const saved = r.result.before && r.result.after < r.result.before ? Math.round((1 - r.result.after / r.result.before) * 100) : 0;
  const first = r.result.outputs[0]?.path;
  const icon = "grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink";
  return (
    <div className={cx("group flex items-center gap-2.5 rounded-xl px-2 py-1 hover:bg-white/[0.04]", r.undone && "opacity-45")}>
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-ink-3">{r.undone ? <RotateCcw size={11} /> : <Check size={12} />}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[11.5px] text-ink">{r.label}</div>
        <div className="truncate text-[10px] text-ink-4">
          {r.undone ? "Undone" : r.result.text ? r.result.text.split("\n")[0] : saved ? `${kb(r.result.before)} → ${kb(r.result.after)} · −${saved}%` : `${r.result.outputs.length} file${r.result.outputs.length === 1 ? "" : "s"}`}
        </div>
      </div>
      <span className="flex opacity-0 transition-opacity group-hover:opacity-100">
        {!r.undone && first && (
          <>
            <button title="Show in folder" className={icon} onClick={() => void api.revealPath(first)}>
              <FolderOpen size={12} />
            </button>
            <button title="Open" className={icon} onClick={() => void api.openPath(first)}>
              <ExternalLink size={12} />
            </button>
            <button title="Undo: delete the result (Recycle Bin)" className={icon} onClick={() => void undoRecord(r)}>
              <RotateCcw size={12} />
            </button>
          </>
        )}
        <button title="Remove from this list (your files stay)" className={icon} onClick={() => useWorkshop.setState((s) => ({ recent: s.recent.filter((x) => x.id !== r.id) }))}>
          <X size={12} />
        </button>
      </span>
    </div>
  );
}

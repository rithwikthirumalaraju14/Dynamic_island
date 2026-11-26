import { AnimatePresence, motion } from "motion/react";
import { Mic, Play, Plus, ScrollText, Trash2 } from "lucide-react";
import { cx } from "../../lib/util";
import { activeScript, deleteScript, newScript, readingMinutes, setVoice, startPrompter, tokenize, updateScript, usePrompter } from "../../state/teleprompter";
import { Segmented, Toggle, spring } from "../../ui/primitives";
import type { IslandModule } from "../types";

const fmtMin = (m: number) => (m < 1 ? `${Math.max(1, Math.round(m * 60))}s` : `${Math.floor(m)}m ${String(Math.round((m % 1) * 60)).padStart(2, "0")}s`);

function PrompterView() {
  const s = usePrompter();
  const script = activeScript(s);
  const words = script ? tokenize(script.text).count : 0;
  return (
    <div className="flex h-full gap-3">
      {/* scripts */}
      <div className="flex w-[178px] shrink-0 flex-col gap-1">
        <button
          onClick={() => newScript()}
          className="flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-[11.5px] font-medium text-ink-2 ring-1 ring-white/8 transition-colors hover:bg-white/6 hover:text-ink"
        >
          <Plus size={13} /> New script
        </button>
        <div className="scroll min-h-0 flex-1 space-y-0.5 pr-0.5">
          <AnimatePresence initial={false}>
            {s.scripts.map((x) => (
              <motion.button
                key={x.id}
                layout="position"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={spring}
                onClick={() => usePrompter.setState({ activeId: x.id })}
                className={cx("group flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors", x.id === s.activeId ? "bg-white/10" : "hover:bg-white/5")}
              >
                <ScrollText size={12} className={x.id === s.activeId ? "text-[var(--accent-ink)]" : "text-ink-4"} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11.5px] font-medium text-ink">{x.title || "Untitled"}</span>
                  <span className="block text-[10px] text-ink-4">{fmtMin(readingMinutes(x.text, s.wpm))}</span>
                </span>
                <span
                  role="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteScript(x.id);
                  }}
                  className="grid h-5 w-5 place-items-center rounded-full text-ink-4 opacity-0 transition hover:bg-white/10 hover:text-bad group-hover:opacity-100"
                  title="Delete script"
                >
                  <Trash2 size={11} />
                </span>
              </motion.button>
            ))}
          </AnimatePresence>
        </div>
      </div>

      {/* editor */}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {script ? (
          <>
            <input
              value={script.title}
              onChange={(e) => updateScript(script.id, { title: e.target.value })}
              placeholder="Script title"
              className="bg-transparent text-[14px] font-semibold outline-none placeholder:text-ink-4"
            />
            <textarea
              value={script.text}
              onChange={(e) => updateScript(script.id, { text: e.target.value })}
              placeholder={"Write or paste what you want to say.\n\nLeave a blank line between paragraphs."}
              className="scroll min-h-0 flex-1 resize-none rounded-xl bg-black/25 px-3 py-2.5 text-[12.5px] leading-relaxed text-ink outline-none ring-1 ring-white/6 placeholder:text-ink-4 focus:ring-[var(--accent)]/40"
            />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-ink-3">
              <span className="tabular">
                {words} words · {fmtMin(words / Math.max(60, s.wpm))}
              </span>
              <span className="flex items-center gap-1.5">
                Speed
                <Segmented id="prompter-wpm" value={String(s.wpm)} onChange={(v) => s.set({ wpm: +v })} options={[110, 150, 190].map((v) => ({ value: String(v), label: `${v}` }))} />
              </span>
              <span className="flex items-center gap-1.5">
                Size
                <Segmented id="prompter-size" value={String(s.fontSize)} onChange={(v) => s.set({ fontSize: +v })} options={[{ value: "22", label: "S" }, { value: "26", label: "M" }, { value: "32", label: "L" }]} />
              </span>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] px-3 py-2 ring-1 ring-white/[0.05]">
              <Mic size={14} className={s.voice ? "text-good" : "text-ink-3"} />
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] font-semibold text-ink">Follow my voice</div>
                <div className="truncate text-[10.5px] text-ink-3">{s.voiceError ?? "Scrolls as you speak, waits when you stop. Offline: Windows listens only for your script."}</div>
              </div>
              <Toggle checked={s.voice} onChange={setVoice} label="Follow my voice" />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] text-ink-4">Hidden from screen sharing while it runs · Ctrl+Alt+R from any app</span>
              <motion.button
                whileTap={{ y: 1 }}
                whileHover={{ y: -1 }}
                onClick={startPrompter}
                disabled={!words}
                className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-1.5 text-[12px] font-semibold text-black disabled:opacity-40"
              >
                <Play size={12} fill="currentColor" /> Start
              </motion.button>
            </div>
          </>
        ) : (
          <button onClick={() => newScript()} className="m-auto rounded-2xl border border-dashed border-white/12 px-6 py-8 text-[12px] text-ink-3 hover:text-ink-2">
            Write your first script
          </button>
        )}
      </div>
    </div>
  );
}

/** The pill while a read is on but the island is collapsed (e.g. you clicked away). */
function usePrompterActivity() {
  const phase = usePrompter((s) => s.phase);
  const progress = usePrompter((s) => s.progress);
  const voice = usePrompter((s) => s.voice);
  if (phase === "idle") return null;
  return {
    priority: 93,
    width: 260,
    opens: "prompter",
    left: <ScrollText size={15} className="text-[var(--accent-ink)]" />,
    center: (
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-[11.5px] font-semibold text-ink">Teleprompter {phase === "paused" ? "· paused" : ""}</span>
        <span className="truncate text-[10.5px] text-ink-3">{voice ? "Following your voice" : `${Math.round(progress * 100)}% read`}</span>
      </span>
    ),
  };
}

export const prompterModule: IslandModule = {
  id: "prompter",
  title: "Prompter",
  icon: ScrollText,
  size: { w: 640, h: 400 },
  View: PrompterView,
  useActivity: usePrompterActivity,
  description: "A teleprompter right under your camera: fixed speed or following your voice, hidden from screen sharing.",
};

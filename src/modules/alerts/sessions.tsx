import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, BookOpen, Check, ChevronRight, CircleDot, ExternalLink, FileCode2, FolderOpen, GitBranch, Globe, ListChecks, MessageCircleQuestion, MessageSquareText, Pencil, Search, Sparkles, TerminalSquare, Users, X, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { Activity } from "../types";
import { openFileViewer } from "../../ui/FileViewer";
import { agentInfo } from "../../lib/agentCatalog";
import { api } from "../../lib/bridge";
import { AgentAvatar, Helpers } from "../../pet/AgentAvatar";
import { useAgentProfile, useAgentProfiles } from "../../state/agentProfiles";
import { cx, timeAgo } from "../../lib/util";
import { focusSession, hostName, isInternalPrompt, sessionSummary, useAgents, type AgentSession, type AgentStep } from "../../state/agents";
import { IconButton, Marquee, spring } from "../../ui/primitives";
import { useIsland } from "../../state/island";
import { useSettings } from "../../state/settings";
import { play } from "../../lib/sound";
import { toast } from "../../state/toast";

const CLAUDE = "#d97757";
export const sourceColor = (source: string) => agentInfo(source).color ?? CLAUDE;

const elapsed = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(s % 60).padStart(2, "0")}`;
};

function useSecondTick(active: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => set((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [active]);
}

/** Claude-style starburst: spins while working, pulses amber while waiting, check when done. */
export function AgentSpinner({ state, color, size = 22 }: { state: AgentSession["state"]; color: string; size?: number }) {
  if (state === "done")
    return (
      <span className="grid shrink-0 place-items-center rounded-full bg-good text-black" style={{ width: size, height: size }}>
        <Check size={size * 0.6} strokeWidth={3} />
      </span>
    );
  if (state === "waiting")
    return (
      <span className="relative grid shrink-0 place-items-center rounded-full bg-warn text-black" style={{ width: size, height: size }}>
        <MessageCircleQuestion size={size * 0.62} />
        <span className="absolute inset-0 animate-ping rounded-full bg-warn/50" style={{ animationDuration: "1.6s" }} />
      </span>
    );
  return (
    // Ticks in 8 steps (~3 repaints/s) instead of spinning at 60fps: agent sessions can run for
    // hours and a smooth spinner would keep the GPU busy the whole time.
    <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0" style={{ animation: "spin 2.4s steps(8) infinite", color }}>
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={i} x="11" y="1.5" width="2" height="7.5" rx="1" fill="currentColor" opacity={0.35 + (i / 8) * 0.65} transform={`rotate(${i * 45} 12 12)`} />
      ))}
    </svg>
  );
}

/** Live sessions in a stable order (oldest first), so stepping through them doesn't jump around. */
function useLiveSessions() {
  const sessions = useAgents((s) => s.sessions);
  const overrides = useAgentProfiles((s) => s.overrides);
  return Object.values(sessions)
    .filter((s) => s.state !== "done" && !s.quiet && !overrides[agentInfo(s.source).id]?.quiet)
    .sort((a, b) => a.startedAt - b.startedAt);
}

/** One pill card per live session (waiting ones first); the island's deck lets you swipe through them. */
export function useSessionActivity(): Activity[] | null {
  const live = useLiveSessions();
  const overrides = useAgentProfiles((x) => x.overrides);
  useSecondTick(live.length > 0);
  if (!live.length) return null;

  const prof = (src: string) => {
    const info = agentInfo(src);
    return { ...info, pet: overrides[info.id]?.pet ?? info.pet };
  };

  return live.map((s): Activity => {
    const p = prof(s.source);
    const color = p.color;
    const label = `${p.name}${s.project ? ` · ${s.project}` : ""}`;
    const avatar = <AgentAvatar pet={p.pet} color={color} state={s.state} size={24} />;
    if (s.state === "waiting") {
      return {
        key: s.id,
        priority: 91,
        width: 430,
        opens: "agents",
        left: avatar,
        center: (
          <span className="flex min-w-0 flex-col items-center text-center leading-tight">
            <span className="max-w-full truncate text-[11.5px] font-semibold text-warn">Needs your input · {s.project || p.name}</span>
            <Marquee text={s.message || "Waiting for you to respond"} className="max-w-[220px] text-[10.5px] text-ink-2" />
          </span>
        ),
        right: s.window ? (
          // Only this chip jumps to the agent's window; clicking the rest of the pill opens the island.
          <motion.button
            whileTap={{ scale: 0.92 }}
            onClick={(e) => {
              e.stopPropagation();
              focusSession(s);
            }}
            title={`Answer in ${hostName(s.host)}`}
            className="flex items-center gap-1 rounded-full bg-warn px-2 py-0.5 text-[10.5px] font-semibold text-black hover:brightness-110"
          >
            {hostName(s.host)} <ArrowUpRight size={11} strokeWidth={2.6} />
          </motion.button>
        ) : (
          <span className="tabular text-[11px] font-semibold text-ink-3">{elapsed(Date.now() - s.lastAt)}</span>
        ),
      };
    }
    return {
      key: s.id,
      priority: 44,
      width: 400,
      opens: "agents",
      left: avatar,
      center: (
        <span className="flex min-w-0 flex-col items-center text-center leading-tight">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={s.detail}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="block max-w-full truncate text-[11.5px] font-semibold text-ink"
            >
              {s.detail}
            </motion.span>
          </AnimatePresence>
          <span className="max-w-full truncate text-[10.5px] text-ink-3">{label}</span>
        </span>
      ),
      right: (
        <span className="tabular text-[11.5px] font-semibold" style={{ color }}>
          {elapsed(Date.now() - s.startedAt)}
        </span>
      ),
    };
  });
}

const STEP_ICON: Record<string, LucideIcon> = { edit: Pencil, read: BookOpen, run: TerminalSquare, search: Search, web: Globe, agent: Users, plan: ListChecks, think: Sparkles };

/** "+12 −3" for edits. */
function Diff({ added = 0, removed = 0, size = "sm" }: { added?: number; removed?: number; size?: "sm" | "xs" }) {
  if (!added && !removed) return null;
  return (
    <span className={cx("tabular inline-flex shrink-0 items-center gap-1 font-semibold", size === "xs" ? "text-[9.5px]" : "text-[10.5px]")}>
      {added > 0 && <span className="text-good">+{added}</span>}
      {removed > 0 && <span className="text-bad/90">−{removed}</span>}
    </span>
  );
}

/** An edit, as removed (red) and added (green) lines. */
function DiffView({ diff }: { diff: string }) {
  return (
    <pre className="scroll max-h-[140px] overflow-auto rounded-lg bg-black/40 px-2.5 py-1.5 font-mono text-[10px] leading-[1.6] ring-1 ring-white/6">
      {diff.split("\n").map((l, i) => (
        <div key={i} className={cx("whitespace-pre", l.startsWith("+ ") ? "bg-good/[0.07] text-good" : l.startsWith("- ") ? "bg-bad/[0.07] text-bad/90" : "text-ink-4")}>
          {l}
        </div>
      ))}
    </pre>
  );
}

function FileButtons({ path, diff }: { path?: string; diff?: string }) {
  if (!path) return null;
  const btn = "flex items-center gap-1 rounded-full bg-white/7 px-2 py-0.5 text-[10px] font-medium text-ink-2 hover:bg-white/12 hover:text-ink";
  return (
    <div className="mt-1 flex gap-1">
      <button onClick={() => openFileViewer(path, diff ? [diff] : [])} className={btn}>
        <ExternalLink size={9} /> View file
      </button>
      <button onClick={() => void api.revealPath(path)} className={btn}>
        <FolderOpen size={9} /> Show in folder
      </button>
    </div>
  );
}

function StepRow({ a, current, color }: { a: AgentStep; current: boolean; color: string }) {
  const Icon = STEP_ICON[a.cat ?? ""] ?? CircleDot;
  const [open, setOpen] = useState(false);
  const canOpen = !!a.diff;
  return (
    <div>
    <motion.div
      initial={{ opacity: 0, x: -4 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.18 }}
      onClick={canOpen ? () => setOpen(!open) : undefined}
      className={cx("flex items-center gap-2 rounded-md text-[10.5px]", canOpen && "-mx-1 cursor-pointer px-1 hover:bg-white/[0.04]")}
      title={canOpen ? (open ? "Hide the change" : "Show the change") : undefined}
    >
      <span
        className={cx("grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md", current && "animate-[breathe_1.4s_ease-in-out_infinite]")}
        style={{ background: a.failed ? "color-mix(in oklab, var(--color-bad) 22%, transparent)" : current ? `color-mix(in oklab, ${color} 24%, transparent)` : "rgb(255 255 255 / 0.05)", color: a.failed ? "var(--color-bad)" : current ? color : "rgb(255 255 255 / 0.45)" }}
      >
        <Icon size={10} strokeWidth={2.4} />
      </span>
      <span className={cx("min-w-0 flex-1 truncate", a.failed ? "text-bad/90" : current ? "text-ink" : "text-ink-3")}>{a.detail}</span>
      <Diff added={a.added} removed={a.removed} size="xs" />
      {canOpen && <ChevronRight size={10} className={cx("shrink-0 text-ink-4 transition-transform", open && "rotate-90")} />}
      <span className="tabular shrink-0 text-[9.5px] text-ink-4">{timeAgo(a.at)}</span>
    </motion.div>
    <AnimatePresence initial={false}>
      {open && a.diff && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden pt-1 pl-[26px]">
          <DiffView diff={a.diff} />
          <FileButtons path={a.path} diff={a.diff} />
        </motion.div>
      )}
    </AnimatePresence>
    </div>
  );
}

/** The agent's final reply: a few lines, expandable. */
function Reply({ text, color }: { text: string; color: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220 || text.split("\n").length > 4;
  return (
    <div className="mt-2 rounded-xl bg-black/25 px-3 py-2 ring-1 ring-white/5">
      <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold" style={{ color }}>
        <MessageSquareText size={10} /> Last reply
      </div>
      <div className={cx("text-[11px] leading-relaxed whitespace-pre-wrap text-ink-2", !open && "line-clamp-4")}>{text}</div>
      {long && (
        <button onClick={() => setOpen(!open)} className="mt-1 text-[10.5px] font-medium text-ink-3 hover:text-ink">
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

/**
 * Drag an agent's pet out of its card to put the agents' pets on your desktop (the agent dock).
 * A short drag springs back; the island stays open while you drag.
 */
function DragOutPet({ children }: { children: React.ReactNode }) {
  const [out, setOut] = useState(false);
  return (
    <motion.div
      drag
      dragSnapToOrigin
      dragElastic={0.55}
      dragMomentum={false}
      whileDrag={{ zIndex: 50, cursor: "grabbing" }}
      onDragStart={() => useIsland.getState().hold(1)}
      onDrag={(_, info) => setOut(Math.hypot(info.offset.x, info.offset.y) > 70)}
      onDragEnd={(_, info) => {
        useIsland.getState().hold(-1);
        setOut(false);
        if (Math.hypot(info.offset.x, info.offset.y) > 70) {
          const was = useSettings.getState().agentDock;
          useSettings.getState().set({ agentDock: true });
          play("pop");
          if (!was) toast("Agents are on your desktop — drag them anywhere");
        }
      }}
      className="relative cursor-grab touch-none"
      title="Drag out to put the agents on your desktop"
    >
      {children}
      {out && <span className="pointer-events-none absolute -bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/80 px-1.5 py-0.5 text-[9px] font-semibold whitespace-nowrap text-ink">Let go</span>}
    </motion.div>
  );
}

export function SessionCard({ s }: { s: AgentSession }) {
  const dismiss = useAgents((x) => x.dismiss);
  const [allSteps, setAllSteps] = useState(false);
  useSecondTick(s.state !== "done");
  const p = useAgentProfile(s.source);
  const color = p.color;
  const lastFailed = !!s.actions.at(-1)?.failed && s.state === "working";
  const steps = allSteps ? s.actions : s.actions.slice(-4);
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4, transition: { duration: 0.15 } }}
      transition={spring}
      className={cx(
        "group rounded-2xl p-3 ring-1",
        s.state === "waiting" ? "bg-warn/[0.07] ring-warn/25" : s.state === "done" ? "bg-good/[0.05] ring-good/15" : "bg-white/[0.045] ring-white/[0.06]",
      )}
    >
      <div className="flex items-center gap-2.5">
        <DragOutPet>
          <AgentAvatar pet={p.pet} color={color} state={s.quiet ? undefined : s.state} size={32} still={false} activity={s.activity} failed={lastFailed} glow />
        </DragOutPet>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[12.5px] font-semibold">{s.project || p.name}</span>
            <span className="shrink-0 text-[10.5px]" style={{ color }}>
              {p.name}
            </span>
            {s.branch && (
              <span className="inline-flex min-w-0 shrink items-center gap-0.5 rounded-full bg-white/6 px-1.5 py-[1px] text-[9.5px] text-ink-3" title={`Branch ${s.branch}`}>
                <GitBranch size={9} />
                <span className="truncate">{s.branch}</span>
              </span>
            )}
            <Helpers pet={p.pet} color={color} count={s.state === "done" ? 0 : (s.helpers ?? 0)} />
          </div>
          <div className={cx("truncate text-[11px]", s.state === "waiting" ? "text-warn" : lastFailed ? "text-bad/90" : "text-ink-3")}>
            {s.state === "done"
              ? [s.stopped ? "Stopped" : "Finished", sessionSummary(s)].filter(Boolean).join(" · ")
              : s.quiet
                ? `Quiet for ${Math.max(1, Math.round((Date.now() - s.lastAt) / 60000))}m — it may be waiting in its window`
                : s.state === "waiting"
                  ? s.message || "Needs your input"
                  : s.detail}
          </div>
        </div>
        {s.window !== 0 && s.state !== "done" && (
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ y: 1 }}
            onClick={() => focusSession(s)}
            className={cx(
              "flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold",
              s.state === "waiting" ? "bg-warn text-black" : "bg-white/9 text-ink-2 hover:bg-white/14 hover:text-ink",
            )}
            title={`Bring ${hostName(s.host)} to the front`}
          >
            {s.state === "waiting" ? "Answer in" : "Open"} {hostName(s.host)} <ArrowUpRight size={11} strokeWidth={2.6} />
          </motion.button>
        )}
        <span className="tabular shrink-0 text-[11px] text-ink-3">{s.state === "done" ? timeAgo(s.endedAt ?? s.lastAt) : elapsed(Date.now() - s.startedAt)}</span>
        <IconButton label="Dismiss" size="sm" className="opacity-0 group-hover:opacity-100" onClick={() => dismiss(s.id)}>
          <X size={12} />
        </IconButton>
      </div>

      {s.tools > 0 && (
        <div className="mt-2 flex items-center gap-2.5 pl-[46px] text-[10.5px] text-ink-3">
          <span className="tabular">
            {s.tools} step{s.tools === 1 ? "" : "s"}
          </span>
          {s.files.length > 0 && (
            <span className="tabular">
              {s.files.length} file{s.files.length === 1 ? "" : "s"}
            </span>
          )}
          <Diff added={s.added} removed={s.removed} />
          {!!s.failed && <span className="text-bad/80">{s.failed} failed</span>}
        </div>
      )}

      {s.prompt && !isInternalPrompt(s.prompt) && <div className="mt-2 line-clamp-2 border-l-2 pl-2 text-[11px] text-ink-2 italic" style={{ borderColor: color }}>“{s.prompt}”</div>}

      {steps.length > 0 && (
        <div className="mt-2 space-y-1">
          {steps.map((a, i, arr) => (
            <StepRow key={`${a.at}-${i}`} a={a} color={color} current={i === arr.length - 1 && s.state === "working"} />
          ))}
          {s.actions.length > 4 && (
            <button onClick={() => setAllSteps(!allSteps)} className="pl-[26px] text-[10.5px] font-medium text-ink-3 hover:text-ink">
              {allSteps ? "Show fewer steps" : `Show all ${s.actions.length} steps`}
            </button>
          )}
        </div>
      )}

      {s.state === "done" && s.reply && <Reply text={s.reply} color={color} />}

      {s.files.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {s.files.slice(0, 6).map((f) => {
            const st = s.fileStats?.[f];
            return (
              <button
                key={f}
                onClick={() => st?.path && openFileViewer(st.path, s.actions.filter((x) => x.path === st.path && x.diff).map((x) => x.diff!))}
                disabled={!st?.path}
                title={st?.path ? `View ${st.path}` : f}
                className="inline-flex items-center gap-1 rounded-full bg-white/7 px-2 py-0.5 text-[10px] text-ink-2 enabled:hover:bg-white/12 enabled:hover:text-ink"
              >
                <FileCode2 size={10} /> {f}
                {st && <Diff added={st.added} removed={st.removed} size="xs" />}
              </button>
            );
          })}
          {s.files.length > 6 && <span className="px-1 text-[10px] text-ink-4">+{s.files.length - 6}</span>}
        </div>
      )}
    </motion.div>
  );
}

type SessionFilter = "all" | "needs" | "working" | "done";

/** A finished session from earlier today, as one row. */
function HistoryRow({ s }: { s: AgentSession }) {
  const p = useAgentProfile(s.source);
  return (
    <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-white/[0.035]" title={s.reply || undefined}>
      <AgentAvatar pet={p.pet} color={p.color} size={20} />
      <span className="min-w-0 flex-1 truncate text-[11px] text-ink-2">
        <b className="font-semibold text-ink">{s.project || p.name}</b> · {s.prompt && !isInternalPrompt(s.prompt) ? s.prompt : p.name}
      </span>
      <Diff added={s.added} removed={s.removed} size="xs" />
      <span className="tabular shrink-0 text-[10px] text-ink-4">{sessionSummary(s) || "—"}</span>
      <span className="tabular shrink-0 text-[10px] text-ink-4">{timeAgo(s.endedAt ?? s.lastAt)}</span>
    </div>
  );
}

const STATE_CHIP: Record<AgentSession["state"], { label: string; cls: string }> = {
  working: { label: "Working", cls: "bg-white/8 text-ink-2" },
  waiting: { label: "Needs you", cls: "bg-warn/18 text-warn" },
  done: { label: "Done", cls: "bg-good/15 text-good" },
};

/** One session as a single row; click it for the steps, diffs and last reply. */
function SessionRow({ s, onOpen }: { s: AgentSession; onOpen: () => void }) {
  const p = useAgentProfile(s.source);
  useSecondTick(s.state !== "done");
  const chip = STATE_CHIP[s.state] ?? STATE_CHIP.working;
  return (
    <motion.button
      layout="position"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4, transition: { duration: 0.15 } }}
      transition={spring}
      whileTap={{ scale: 0.99 }}
      onClick={onOpen}
      className={cx(
        "group flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left ring-1 transition-colors",
        s.state === "waiting" ? "bg-warn/[0.06] ring-warn/20 hover:bg-warn/[0.09]" : "bg-white/[0.035] ring-white/[0.05] hover:bg-white/[0.06]",
      )}
    >
      <AgentAvatar pet={p.pet} color={p.color} state={s.state} size={30} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] font-semibold text-ink">{s.project || p.name}</span>
          <span className="shrink-0 text-[10.5px] font-medium" style={{ color: p.color }}>
            {p.name}
          </span>
          <span className={cx("shrink-0 rounded-full px-1.5 py-[1px] text-[9.5px] font-semibold", chip.cls)}>{chip.label}</span>
        </span>
        <span className="block truncate text-[11px] text-ink-3">{s.state === "waiting" ? s.message || "Waiting for you" : s.state === "done" ? sessionSummary(s) || "Finished" : s.detail || "Working…"}</span>
      </span>
      <Diff added={s.added} removed={s.removed} size="xs" />
      <span className="tabular shrink-0 text-[10.5px] font-semibold" style={{ color: s.state === "done" ? undefined : p.color }}>
        {s.state === "done" ? timeAgo(s.endedAt ?? s.lastAt) : elapsed(Date.now() - s.startedAt)}
      </span>
      <ChevronRight size={13} className="shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5" />
    </motion.button>
  );
}

export function SessionsSection({ onOpen }: { onOpen: (id: string) => void }) {
  const sessions = useAgents((s) => s.sessions);
  const history = useAgents((s) => s.history);
  const asks = useAgents((s) => s.asks);
  const [filter, setFilter] = useState<SessionFilter>("all");
  const [showHistory, setShowHistory] = useState(false);
  const all = Object.values(sessions);
  const counts = {
    all: all.length,
    needs: all.filter((x) => x.state === "waiting").length,
    working: all.filter((x) => x.state === "working").length,
    done: all.filter((x) => x.state === "done").length,
  };
  const list = all
    .filter((x) => (filter === "all" ? true : filter === "needs" ? x.state === "waiting" : x.state === filter))
    .sort((a, b) => {
      const rank = (x: AgentSession) => (x.state === "waiting" ? 0 : x.state === "working" ? 1 : 2);
      return rank(a) - rank(b) || b.lastAt - a.lastAt;
    });
  if (!all.length && !history.length) return null;
  const chip = (id: SessionFilter, label: string) => (
    <button
      key={id}
      onClick={() => setFilter(id)}
      className={cx(
        "relative flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-medium transition-colors",
        filter === id ? "text-ink" : "text-ink-3 hover:text-ink-2",
      )}
    >
      {filter === id && <motion.span layoutId="session-filter" transition={spring} className="absolute inset-0 rounded-full bg-white/10" />}
      <span className="relative">{label}</span>
      {counts[id] > 0 && <span className={cx("tabular relative", id === "needs" ? "text-warn" : "text-ink-4")}>{counts[id]}</span>}
    </button>
  );
  return (
    <div className="mb-2 space-y-1.5">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11.5px] font-semibold text-ink-3">Sessions</span>
        {all.length > 1 && (
          <div className="flex items-center">
            {chip("all", "All")}
            {chip("needs", "Needs me")}
            {chip("working", "Working")}
            {chip("done", "Done")}
          </div>
        )}
      </div>
      <div className="space-y-1">
        <AnimatePresence initial={false} mode="popLayout">
          {list.map((s) => (
            <SessionRow key={s.id} s={s} onOpen={() => onOpen(s.id)} />
          ))}
        </AnimatePresence>
      </div>
      {!list.length && all.length > 0 && (
        <div className="rounded-2xl border border-dashed border-white/8 py-4 text-center text-[11px] text-ink-3">
          {filter === "needs" ? (Object.keys(asks).length ? "Answer the requests above" : "Nothing needs you right now") : "No sessions here"}
        </div>
      )}
      {history.length > 0 && (
        <div className="pt-1">
          <button onClick={() => setShowHistory(!showHistory)} className="flex w-full items-center gap-1.5 px-1 py-1 text-[11.5px] font-semibold text-ink-3 hover:text-ink-2">
            <ChevronRight size={11} className={cx("transition-transform", showHistory && "rotate-90")} />
            Earlier today <span className="tabular text-ink-4">{history.length}</span>
          </button>
          <AnimatePresence initial={false}>
            {showHistory && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                {history.map((s) => (
                  <HistoryRow key={`${s.id}-${s.endedAt ?? s.lastAt}`} s={s} />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

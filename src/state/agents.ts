import { create } from "zustand";
import { api, type AgentAsk, type AgentEvent, type AskDecision } from "../lib/bridge";
import { RETENTION_MS, useSettings } from "./settings";
import { persist } from "../lib/persist";

export type SessionState = "working" | "waiting" | "done";

export interface AgentSession {
  id: string;
  source: string;
  project: string;
  state: SessionState;
  startedAt: number;
  lastAt: number;
  endedAt?: number;
  /** What it's doing right now, e.g. "Editing Island.tsx". */
  detail: string;
  prompt: string;
  /** Message from a "needs input" / "finished" event. */
  message: string;
  tools: number;
  /** Basenames of files written/edited this run (most recent first). */
  files: string[];
  actions: AgentStep[];
  /** Terminal/IDE window the agent runs in (0 if unknown) and its app. */
  window: number;
  host: string;
  /** Git branch of the project, if it's a repo. */
  branch?: string;
  /** Lines added / removed by this run's edits. */
  added?: number;
  removed?: number;
  /** The agent's last reply (shown when it finishes). */
  reply?: string;
  /** Sub-agents it has running right now (shown as little helpers next to its pet). */
  helpers?: number;
  /** The newest step's kind, for the pet's prop ("edit", "run", …). */
  activity?: string;
  failed?: number;
  /** The agent's transcript, used to notice when you stopped it (Claude Code fires no event then). */
  transcript?: string;
  /** No activity for a while: shown as quiet, out of the notch's live stack. */
  quiet?: boolean;
  /** You stopped it (interrupted) rather than it finishing. */
  stopped?: boolean;
  /** Per-file edit totals for this run, by file name. */
  fileStats?: Record<string, { path: string; added: number; removed: number; edits: number }>;
}

export interface AgentStep {
  at: number;
  detail: string;
  /** edit | read | run | search | web | agent | plan | think | other */
  cat?: string;
  file?: string;
  /** Full path, to open the file. */
  path?: string;
  /** The change itself ("- old" / "+ new" lines), for edits. */
  diff?: string;
  added?: number;
  removed?: number;
  failed?: boolean;
}

interface AgentsState {
  sessions: Record<string, AgentSession>;
  /** Finished sessions from today, newest first (kept after they leave the live list). */
  history: AgentSession[];
  /** Permission prompts and questions waiting on you (answered from the notch). Not persisted. */
  asks: Record<string, AgentAsk>;
  apply: (e: AgentEvent) => AgentSession | null;
  dismiss: (id: string) => void;
  addAsk: (a: AgentAsk) => void;
  removeAsk: (id: string) => void;
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** Machine-generated "prompts" (e.g. `<task-notification>…`), not something the user typed. */
export const isInternalPrompt = (p: string) => /^\s*<[a-z][\w-]*>/i.test(p);

export const useAgents = create<AgentsState>((set, get) => ({
  sessions: {},
  history: [],
  asks: {},
  addAsk: (a) => {
    // The session shows as waiting on you, with the request as its message.
    const all = { ...get().sessions };
    const key = a.session || `${a.source}:${a.project}`;
    const prev = all[key];
    const now = a.at || Date.now();
    all[key] = {
      ...(prev ?? { id: key, source: a.source, project: a.project, startedAt: now, prompt: "", tools: 0, files: [], actions: [], window: 0, host: "" }),
      state: "waiting",
      lastAt: now,
      endedAt: undefined,
      detail: "Waiting for you",
      message: a.kind === "question" ? a.questions[0]?.question || a.title : a.title,
      ...(a.window ? { window: a.window, host: a.host } : {}),
    } as AgentSession;
    set({ sessions: all, asks: { ...get().asks, [a.id]: { ...a, session: key } } });
  },
  removeAsk: (id) => {
    const { [id]: gone, ...rest } = get().asks;
    if (!gone) return;
    set({ asks: rest });
  },
  apply: (e) => {
    // The agent moved on (you answered in the terminal, or it continued): its cards are stale.
    if (e.kind !== "attention" && e.kind !== "info") {
      const asks = get().asks;
      const stale = Object.values(asks).filter((a) => a.session === e.session);
      if (stale.length) set({ asks: Object.fromEntries(Object.entries(asks).filter(([, a]) => a.session !== e.session)) });
    }
    const all = { ...get().sessions };
    const prev = all[e.session];
    const fresh = (): AgentSession => ({
      id: e.session,
      source: e.source,
      project: e.project,
      state: "working",
      startedAt: e.at,
      lastAt: e.at,
      detail: "Thinking…",
      prompt: "",
      message: "",
      tools: 0,
      files: [],
      actions: [],
      window: e.window,
      host: e.host,
    });
    let s: AgentSession;
    switch (e.kind) {
      case "start":
        // Claude Code also "submits" its own messages (a background task finishing, slash
        // commands). Those continue the current task: keep the user's prompt and progress.
        if (isInternalPrompt(e.body)) {
          s = prev
            ? { ...prev, state: "working", lastAt: e.at, endedAt: undefined, detail: "Picking up a background task…" }
            : { ...fresh(), detail: "Picking up a background task…" };
        } else s = { ...fresh(), prompt: e.body, detail: e.detail || "Thinking…" };
        break;
      case "tool": {
        const base = prev && prev.state !== "done" ? prev : fresh();
        const files = e.file ? [baseName(e.file), ...base.files.filter((f) => f !== baseName(e.file))].slice(0, 20) : base.files;
        const step = !!e.tool;
        // A sub-agent starting (Task/Agent tool) adds a little helper next to the pet.
        const helper = e.category === "agent" ? 1 : 0;
        s = {
          ...base,
          state: "working",
          lastAt: e.at,
          detail: e.detail || base.detail,
          // Progress pings ("Thinking…", unnamed steps) update the line but aren't counted as steps.
          tools: base.tools + (step ? 1 : 0),
          files,
          activity: e.category || base.activity,
          added: (base.added ?? 0) + (e.added || 0),
          removed: (base.removed ?? 0) + (e.removed || 0),
          helpers: (base.helpers ?? 0) + helper,
          failed: (base.failed ?? 0) + (e.failed ? 1 : 0),
          actions: step
            ? [
                ...base.actions,
                {
                  at: e.at,
                  detail: e.detail,
                  cat: e.category,
                  file: e.file ? baseName(e.file) : undefined,
                  path: e.file || undefined,
                  diff: e.preview || undefined,
                  added: e.added || undefined,
                  removed: e.removed || undefined,
                  failed: e.failed || undefined,
                },
              ].slice(-12)
            : base.actions,
          fileStats:
            e.file && e.category === "edit"
              ? (() => {
                  const k = baseName(e.file);
                  const prevStat = base.fileStats?.[k];
                  return { ...base.fileStats, [k]: { path: e.file, added: (prevStat?.added ?? 0) + (e.added || 0), removed: (prevStat?.removed ?? 0) + (e.removed || 0), edits: (prevStat?.edits ?? 0) + 1 } };
                })()
              : base.fileStats,
        };
        break;
      }
      case "attention":
        s = { ...(prev ?? fresh()), state: "waiting", lastAt: e.at, message: e.body, detail: "Waiting for you" };
        break;
      case "done":
        s = { ...(prev ?? fresh()), state: "done", lastAt: e.at, endedAt: e.at, message: e.body, reply: e.body || prev?.reply, detail: "Finished", helpers: 0, activity: undefined };
        break;
      case "subdone":
        if (!prev) return null;
        s = { ...prev, lastAt: e.at, helpers: Math.max(0, (prev.helpers ?? 0) - 1), actions: [...prev.actions, { at: e.at, detail: "A helper agent finished", cat: "agent" }].slice(-12) };
        break;
      case "end":
        delete all[e.session];
        set({ sessions: all });
        return prev ?? null;
      default:
        return null;
    }
    if (e.window) s = { ...s, window: e.window, host: e.host };
    if (e.branch) s = { ...s, branch: e.branch };
    if (e.transcript) s = { ...s, transcript: e.transcript };
    // Any news means it's not quiet (or stopped) any more.
    if (s.quiet || (s.stopped && s.state !== "done")) s = { ...s, quiet: false, stopped: false };
    all[e.session] = s;
    set({ sessions: all });
    return s;
  },
  dismiss: (id) => {
    const all = { ...get().sessions };
    delete all[id];
    set({ sessions: all });
  },
}));

/** Sends your answer for a pending request. Returns false if it had already lapsed. */
export async function answerAsk(id: string, decision: AskDecision) {
  const a = useAgents.getState().asks[id];
  useAgents.getState().removeAsk(id);
  const ok = await api.answerAgent(id, decision);
  if (ok && a) {
    // Back to work: the agent carries on right away.
    const s = useAgents.getState().sessions[a.session];
    if (s) {
      useAgents.setState({
        sessions: {
          ...useAgents.getState().sessions,
          [a.session]: { ...s, state: "working", detail: decision.behavior === "allow" ? (a.kind === "question" ? "Got your answer" : "Approved — carrying on") : "Denied", message: "" },
        },
      });
    }
  }
  return ok;
}

/** The oldest request still waiting (questions and approvals are answered in order). */
export const nextAsk = (asks: Record<string, AgentAsk>) => Object.values(asks).sort((a, b) => a.at - b.at)[0] ?? null;

/** A working session silent this long gets its transcript checked (did you stop it?). Cheap: it reads only the file's end. */
const CHECK_AFTER_MS = 6_000;
/** After this long with no events (and no transcript to ask), a session shows as quiet. */
const QUIET_AFTER_MS = 3 * 60_000;

/**
 * Notices sessions that ended without telling us. Claude Code fires no event when you stop it
 * (Esc), so a quiet session's transcript is checked: "interrupted" marks it stopped. Agents
 * without a transcript become "quiet" after a few minutes instead of spinning forever.
 */
export function startStaleWatch() {
  let busy = false;
  const id = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const now = Date.now();
      const { sessions, asks } = useAgents.getState();
      const waitingOnAsk = new Set(Object.values(asks).map((a) => a.session));
      for (const s of Object.values(sessions)) {
        if (s.state === "done" || waitingOnAsk.has(s.id)) continue;
        const silent = now - s.lastAt;
        if (silent < CHECK_AFTER_MS) continue;
        let verdict = "unknown";
        if (s.transcript) verdict = await api.agentTranscriptState(s.transcript);
        const cur = useAgents.getState().sessions[s.id];
        if (!cur || cur.lastAt !== s.lastAt) continue; // news arrived meanwhile
        if (verdict === "interrupted" || verdict === "done") {
          const stopped = verdict === "interrupted";
          useAgents.setState({
            sessions: {
              ...useAgents.getState().sessions,
              [s.id]: { ...cur, state: "done", endedAt: now, stopped, quiet: false, helpers: 0, activity: undefined, detail: stopped ? "Stopped" : "Finished", message: "" },
            },
          });
        } else if (cur.quiet && verdict === "working") {
          // A long command (a build, tests) is still running: keep it in the notch.
          useAgents.setState({ sessions: { ...useAgents.getState().sessions, [s.id]: { ...cur, quiet: false } } });
        } else if (verdict === "unknown" && silent >= QUIET_AFTER_MS && !cur.quiet) {
          useAgents.setState({ sessions: { ...useAgents.getState().sessions, [s.id]: { ...cur, quiet: true } } });
        }
      }
    } finally {
      busy = false;
    }
  }, 4_000);
  return () => clearInterval(id);
}

/** Drop finished sessions after a while and forget ones that went silent. */
export function startAgentSweeper() {
  const id = setInterval(() => {
    const now = Date.now();
    const keepDone = RETENTION_MS[useSettings.getState().sessionRetention] ?? 15 * 60_000;
    const all = useAgents.getState().sessions;
    let changed = false;
    const next: Record<string, AgentSession> = {};
    for (const s of Object.values(all)) {
      // Finished: user's retention setting. Still "working" but silent for 30 min: the agent is gone.
      const stale = s.state === "done" ? now - (s.endedAt ?? s.lastAt) > keepDone : now - s.lastAt > 30 * 60_000;
      if (stale) changed = true;
      else next[s.id] = s;
    }
    if (changed) {
      const today = new Date().toDateString();
      const gone = Object.values(all).filter((x) => !next[x.id] && x.state === "done" && new Date(x.endedAt ?? x.lastAt).toDateString() === today);
      const history = [...gone, ...useAgents.getState().history].filter((x) => new Date(x.endedAt ?? x.lastAt).toDateString() === today).slice(0, 30);
      useAgents.setState({ sessions: next, history });
    }
  }, 30_000);
  return () => clearInterval(id);
}

/** "VS Code", "Terminal", "Cursor"… from the host executable. */
export function hostName(exe: string) {
  const e = exe.toLowerCase().replace(/\.exe$/, "");
  const known: Record<string, string> = {
    code: "VS Code", "code - insiders": "VS Code", cursor: "Cursor", windsurf: "Windsurf", antigravity: "Antigravity", "antigravity ide": "Antigravity",
    windowsterminal: "Terminal", powershell: "PowerShell", pwsh: "PowerShell", cmd: "Terminal", conhost: "Terminal",
    "idea64": "IntelliJ", webstorm64: "WebStorm", pycharm64: "PyCharm", zed: "Zed", wezterm: "WezTerm", alacritty: "Alacritty",
  };
  if (known[e]) return known[e];
  if (!e) return "terminal";
  return e
    .split(/[\s_-]+/)
    .map((w) => (w === "ide" ? "IDE" : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

export function focusSession(s: Pick<AgentSession, "window">) {
  if (s.window) void api.focusSourceWindow(s.window);
}

export function sessionSummary(s: AgentSession) {
  const ms = (s.endedAt ?? Date.now()) - s.startedAt;
  // We only saw the end (e.g. the session started before the island was running).
  if (!s.tools && ms < 2000) return "";
  const m = Math.floor(ms / 60000);
  const sec = Math.floor((ms % 60000) / 1000);
  const dur = m ? `${m}m ${sec}s` : `${sec}s`;
  const parts = [dur, `${s.tools} step${s.tools === 1 ? "" : "s"}`];
  if (s.files.length) parts.push(`${s.files.length} file${s.files.length === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

export const hydrateAgents = () =>
  persist(useAgents, {
    key: "agents",
    version: 1,
    pick: (s) => ({ sessions: s.sessions, history: s.history }),
    apply: (d) => d,
  });

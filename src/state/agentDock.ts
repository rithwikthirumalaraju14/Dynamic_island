/**
 * Island side of the agent dock (the desktop window where agents' pets stand, see agentdock.rs).
 * Windows don't share state, so the island sends the dock a small snapshot of live sessions
 * whenever they change, and carries out what you click there (jump to an agent, answer it).
 */
import { emitTo, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { agentInfo } from "../lib/agentCatalog";
import { isTauri, type AskDecision } from "../lib/bridge";
import { agentProfile, useAgentProfiles, type AgentPet } from "./agentProfiles";
import { answerAsk, focusSession, useAgents, type SessionState } from "./agents";
import { useIsland } from "./island";
import { agentPetsOn, useSettings } from "./settings";

export interface DockAgent {
  id: string;
  name: string;
  color: string;
  pet: AgentPet;
  state: SessionState;
  detail: string;
  project: string;
  activity?: string;
  failed?: boolean;
  window: number;
  ask?: { id: string; kind: "permission" | "question"; title: string };
  /** Pets are off: draw a simple badge instead. */
  simple: boolean;
}

export type DockAction =
  | { type: "focus"; id: string }
  | { type: "open" }
  | { type: "answer"; askId: string; decision: AskDecision }
  | { type: "hide" }
  /** Put the pets back in their default corner. */
  | { type: "reset" };

/** How long a finished agent stays on the dock, cheering, before it heads off. */
const DONE_STAY_MS = 10_000;

function snapshot(): DockAgent[] {
  const { sessions, asks } = useAgents.getState();
  const now = Date.now();
  const askBySession = new Map(Object.values(asks).map((a) => [a.session, a]));
  return Object.values(sessions)
    .filter((s) => !s.quiet && !s.stopped)
    .filter((s) => s.state !== "done" || now - (s.endedAt ?? s.lastAt) < DONE_STAY_MS)
    .filter((s) => !agentProfile(s.source).quiet || s.state === "waiting")
    .sort((a, b) => a.startedAt - b.startedAt)
    .slice(-4)
    .map((s) => {
      const p = agentProfile(s.source);
      const a = askBySession.get(s.id);
      return {
        id: s.id,
        name: p.name || agentInfo(s.source).name,
        color: p.color,
        pet: p.pet,
        state: s.state,
        detail: s.state === "waiting" ? s.message || "Needs you" : s.state === "done" ? "All done!" : s.detail,
        project: s.project,
        activity: s.activity,
        failed: !!s.actions.at(-1)?.failed && s.state === "working",
        window: s.window,
        simple: !agentPetsOn(),
        ask: a ? { id: a.id, kind: a.kind, title: a.kind === "question" ? a.questions[0]?.question || a.title : a.title } : undefined,
      };
    });
}

export function startAgentDockBridge() {
  if (!isTauri) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let shown = false;
  const push = () => {
    clearTimeout(timer);
    // Coalesce bursts of tool events into one update.
    timer = setTimeout(() => void emitTo("agents", "dock://state", snapshot()).catch(() => {}), 120);
  };
  const sync = () => {
    const { agentDock: on, agentDockPos: pos } = useSettings.getState();
    if (on !== shown) {
      shown = on;
      void invoke("agent_dock_show", { show: on, x: pos?.[0] ?? null, y: pos?.[1] ?? null }).catch(() => {});
    }
    if (on) push();
  };
  sync();
  const offs = [
    useSettings.subscribe((s, p) => (s.agentDock !== p.agentDock ? sync() : (s.petEnabled !== p.petEnabled || s.agentPetsWithoutMochi !== p.agentPetsWithoutMochi) && shown && push())),
    useAgents.subscribe(() => shown && push()),
    useAgentProfiles.subscribe(() => shown && push()),
  ];
  // Finished pets leave on their own: re-send now and then so they drop off.
  const tick = setInterval(() => shown && push(), 5000);
  // Remember where you dragged the pets (the window reports every move; save once it settles).
  let moveTimer: ReturnType<typeof setTimeout> | undefined;
  const listeners = [
    listen<[number, number]>("dock://moved", ({ payload }) => {
      clearTimeout(moveTimer);
      moveTimer = setTimeout(() => useSettings.getState().set({ agentDockPos: payload }), 400);
    }),
    listen("dock://hello", () => shown && push()),
    listen<DockAction>("dock://action", ({ payload: a }) => {
      if (a.type === "hide") return useSettings.getState().set({ agentDock: false });
      if (a.type === "reset") {
        useSettings.getState().set({ agentDockPos: null });
        return void invoke("agent_dock_show", { show: true, x: null, y: null }).catch(() => {});
      }
      if (a.type === "open") return useIsland.getState().expand("agents", null, true);
      if (a.type === "answer") return void answerAsk(a.askId, a.decision);
      const s = useAgents.getState().sessions[a.id];
      if (s?.window) focusSession(s);
      else useIsland.getState().expand("agents", null, true);
    }),
  ];
  return () => {
    clearTimeout(timer);
    clearTimeout(moveTimer);
    clearInterval(tick);
    offs.forEach((f) => f());
    listeners.forEach((p) => void p.then((u) => u()));
  };
}

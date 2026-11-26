import { AnimatePresence, motion } from "motion/react";
import { BellOff, Bot, Check, ChevronLeft, Copy, Link2, MonitorUp, Plug, RefreshCw, Unplug } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AGENTS, agentInfo, type AgentInfo } from "../../lib/agentCatalog";
import { api, type AgentConnection } from "../../lib/bridge";
import { cx } from "../../lib/util";
import { AgentAvatar } from "../../pet/AgentAvatar";
import { DOT_VARIANTS, useAgentProfile, useAgentProfiles, type AgentPet, type PetFamily } from "../../state/agentProfiles";
import { useAgents, type AgentSession } from "../../state/agents";
import { PALETTES } from "../../state/pet";
import { SPECIES, SPECIES_IDS } from "../../pet/species";
import { toast } from "../../state/toast";
import { IconButton, Popover, spring } from "../../ui/primitives";
import { useSettings } from "../../state/settings";
import { useIsland } from "../../state/island";
import { SessionCard, SessionsSection, useSessionActivity } from "../alerts/sessions";
import { AskList, useAskActivity } from "./AskCard";
import type { IslandModule } from "../types";

const ENDPOINT = "http://127.0.0.1:47823/notify";

const FAMILIES: { id: PetFamily; label: string }[] = [...SPECIES_IDS.map((id) => ({ id, label: SPECIES[id].plural })), { id: "dots", label: "Bots" }];

const optionsFor = (family: PetFamily) => (family === "dots" ? DOT_VARIANTS : PALETTES[family].map((p) => ({ id: p.id, label: p.label })));

/** Pick an agent's character: dot faces or one of the cat/dog breeds. */
function PetPicker({ info }: { info: AgentInfo }) {
  const prof = useAgentProfile(info.id);
  const setPet = useAgentProfiles((s) => s.setPet);
  const [family, setFamily] = useState<PetFamily>(prof.pet.family);
  return (
    <Popover
      align="right"
      width={292}
      estHeight={230}
      trigger={(toggle, open) => (
        <motion.button
          whileTap={{ scale: 0.92 }}
          onClick={(e) => {
            e.stopPropagation();
            setFamily(prof.pet.family);
            toggle();
          }}
          title="Choose this agent's pet"
          className={cx("rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors", open ? "bg-white/14 text-ink" : "bg-white/6 text-ink-2 hover:bg-white/10 hover:text-ink")}
        >
          Pet
        </motion.button>
      )}
    >
      {(close) => (
        <div className="w-full p-1.5">
          <div className="mb-2 flex gap-1 rounded-full bg-white/5 p-0.5">
            {FAMILIES.map((f) => (
              <button
                key={f.id}
                onClick={() => setFamily(f.id)}
                className={cx("flex-1 rounded-full py-1 text-[11px] font-medium transition-colors", family === f.id ? "bg-white/12 text-ink" : "text-ink-3 hover:text-ink-2")}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {optionsFor(family).map((o) => {
              const pet: AgentPet = { family, variant: o.id };
              const on = prof.pet.family === family && prof.pet.variant === o.id;
              return (
                <motion.button
                  key={o.id}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={() => {
                    setPet(info.id, pet);
                    close();
                  }}
                  className={cx("flex flex-col items-center gap-1 rounded-xl py-2 transition-colors", on ? "bg-white/12 ring-1 ring-white/20" : "hover:bg-white/6")}
                >
                  <AgentAvatar pet={pet} color={info.color} size={30} state="working" />
                  <span className="text-[10px] text-ink-3">{o.label}</span>
                </motion.button>
              );
            })}
          </div>
        </div>
      )}
    </Popover>
  );
}

function StatusChip({ conn, live }: { conn?: AgentConnection; live: number }) {
  if (live) return <span className="rounded-full bg-good/15 px-2 py-0.5 text-[10px] font-semibold text-good">{live} live</span>;
  if (conn?.connected) return <span className="rounded-full bg-good/10 px-2 py-0.5 text-[10px] font-medium text-good">Connected</span>;
  if (conn && !conn.supported) return <span className="rounded-full bg-white/6 px-2 py-0.5 text-[10px] font-medium text-ink-3">Via endpoint</span>;
  if (conn && !conn.detected) return <span className="rounded-full bg-white/6 px-2 py-0.5 text-[10px] font-medium text-ink-4">Not found</span>;
  return null;
}

function AgentRow({ info, conn, sessions, onChanged }: { info: AgentInfo; conn?: AgentConnection; sessions: AgentSession[]; onChanged: () => void }) {
  const prof = useAgentProfile(info.id);
  const setQuiet = useAgentProfiles((s) => s.setQuiet);
  const petsOn = useSettings((s) => s.petEnabled || s.agentPetsWithoutMochi);
  const [busy, setBusy] = useState(false);
  const live = sessions.filter((s) => s.state !== "done");
  const latest = live.sort((a, b) => b.lastAt - a.lastAt)[0];

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
      onChanged();
    } catch (e) {
      toast(`${info.name}: ${String(e)}`, undefined, "bad");
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div layout="position" transition={spring} className="group flex items-center gap-3 rounded-2xl px-2.5 py-2 transition-colors hover:bg-white/[0.04]">
      <AgentAvatar pet={prof.pet} color={info.color} state={latest?.state} size={30} still={!latest} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] font-semibold">{info.name}</span>
          <StatusChip conn={conn} live={live.length} />
        </div>
        <div className="truncate text-[10.5px] text-ink-3" title={conn?.path ?? undefined}>
          {latest ? `${latest.project || "Working"} · ${latest.detail}` : conn?.note || info.blurb}
        </div>
      </div>
      <IconButton
        label={prof.quiet ? "Show its sessions in the notch again" : "Keep its sessions out of the notch"}
        size="sm"
        active={prof.quiet}
        className={prof.quiet ? "" : "opacity-0 group-hover:opacity-100"}
        onClick={() => setQuiet(info.id, !prof.quiet)}
      >
        <BellOff size={13} />
      </IconButton>
      {petsOn && <PetPicker info={info} />}
      {conn?.supported &&
        (conn.connected ? (
          <IconButton label={`Disconnect ${info.name} (removes our hooks)`} size="sm" className="opacity-0 group-hover:opacity-100" onClick={() => void run(() => api.disconnectAgent(info.id), `${info.name} disconnected`)}>
            <Unplug size={13} />
          </IconButton>
        ) : (
          <motion.button
            whileTap={{ scale: 0.94 }}
            disabled={busy}
            onClick={() => void run(() => api.connectAgent(info.id), `${info.name} connected`)}
            className={cx(
              "flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
              conn.detected ? "bg-ink text-black hover:bg-white" : "bg-white/8 text-ink-2 hover:bg-white/12",
            )}
            title={conn.detected ? `Adds hooks to ${conn.path}` : `${info.name} wasn't found on this PC; connecting creates ${conn.path}`}
          >
            {busy ? <RefreshCw size={11} className="animate-spin" /> : <Plug size={11} />} Connect
          </motion.button>
        ))}
    </motion.div>
  );
}

function EndpointCard() {
  const [copied, setCopied] = useState(false);
  const sample = `curl -s -X POST ${ENDPOINT} -d "{\\"source\\":\\"My agent\\",\\"kind\\":\\"done\\",\\"title\\":\\"Done\\"}"`;
  return (
    <div className="mt-1 flex items-center gap-3 rounded-2xl bg-white/[0.035] px-3 py-2.5 ring-1 ring-white/[0.05]">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white/6 text-ink-2">
        <Link2 size={15} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-semibold">Any other agent or script</div>
        <div className="truncate font-mono text-[10px] text-ink-3">POST {ENDPOINT}</div>
      </div>
      <motion.button
        whileTap={{ scale: 0.94 }}
        onClick={async () => {
          await navigator.clipboard.writeText(sample);
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        }}
        className="flex items-center gap-1 rounded-full bg-white/8 px-2.5 py-1 text-[11px] font-medium text-ink-2 hover:bg-white/12 hover:text-ink"
        title={sample}
      >
        {copied ? <Check size={11} /> : <Copy size={11} />} {copied ? "Copied" : "Copy example"}
      </motion.button>
    </div>
  );
}

/** Agents' pets can also stand on the desktop, above the taskbar (the agent dock). */
function DockButton() {
  const on = useSettings((s) => s.agentDock);
  return (
    <motion.button
      whileTap={{ scale: 0.95 }}
      role="switch"
      aria-checked={on}
      onClick={() => useSettings.getState().set({ agentDock: !on })}
      title="Live agents stand above your taskbar, saying what they're doing. Click one to jump to it."
      className={cx("flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium ring-1 transition-colors", on ? "bg-[var(--accent)]/16 text-ink ring-[var(--accent)]/45" : "bg-white/[0.05] text-ink-3 ring-white/[0.06] hover:text-ink-2")}
    >
      <MonitorUp size={12} /> Desktop pets
      {on && <Check size={11} strokeWidth={3} className="text-[var(--accent-ink)]" />}
    </motion.button>
  );
}

/** A panel that slides over the list (a session's details, the connections). */
function Sheet({ title, onBack, right, children }: { title: React.ReactNode; onBack: () => void; right?: React.ReactNode; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onBack();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onBack]);
  return (
    <motion.div initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={spring} className="absolute inset-0 flex flex-col bg-island">
      <div className="flex items-center gap-1.5 pb-2">
        <button onClick={onBack} className="flex h-7 items-center gap-1 rounded-full pr-2.5 pl-1.5 text-[11.5px] font-medium text-ink-3 hover:bg-white/8 hover:text-ink">
          <ChevronLeft size={14} /> Back
        </button>
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">{title}</span>
        {right}
      </div>
      <div className="scroll fade-y -my-1 min-h-0 flex-1 py-1 pr-1">{children}</div>
    </motion.div>
  );
}

function ConnectionsList({ conns, refresh }: { conns: AgentConnection[]; refresh: () => void }) {
  const sessions = useAgents((s) => s.sessions);
  const all = Object.values(sessions);
  const byAgent = (id: string) => all.filter((s) => agentInfo(s.source).id === id);
  // Known agents first (live ones on top), then any other source that has posted to the endpoint.
  const extra = [...new Set(all.map((s) => agentInfo(s.source)).filter((i) => !AGENTS.some((a) => a.id === i.id)).map((i) => i.id))].map((id) => agentInfo(all.find((s) => agentInfo(s.source).id === id)!.source));
  const rows = [...AGENTS, ...extra].sort((a, b) => {
    const live = (i: AgentInfo) => byAgent(i.id).filter((s) => s.state !== "done").length;
    const conn = (i: AgentInfo) => (conns.find((c) => c.id === i.id)?.connected ? 1 : 0);
    return live(b) - live(a) || conn(b) - conn(a);
  });
  return (
    <div className="space-y-0.5">
      <AnimatePresence initial={false}>
        {rows.map((info) => (
          <AgentRow key={info.id} info={info} conn={conns.find((c) => c.id === info.id)} sessions={byAgent(info.id)} onChanged={refresh} />
        ))}
      </AnimatePresence>
      <EndpointCard />
    </div>
  );
}

function AgentsView() {
  const sessions = useAgents((s) => s.sessions);
  const history = useAgents((s) => s.history);
  const [conns, setConns] = useState<AgentConnection[]>([]);
  const refresh = useCallback(() => void api.agentConnections().then(setConns), []);
  useEffect(refresh, [refresh]);
  const [open, setOpen] = useState<string | null>(null);
  const [manage, setManage] = useState(false);

  const all = Object.values(sessions);
  const working = all.filter((s) => s.state === "working").length;
  const waiting = all.filter((s) => s.state === "waiting").length;
  const connected = conns.filter((c) => c.connected).length;
  const detail = open ? sessions[open] : undefined;
  const summary = [working && `${working} working`, waiting && `${waiting} need${waiting === 1 ? "s" : ""} you`].filter(Boolean).join(" · ") || (all.length ? "All done" : "No agents running");

  return (
    <div className="relative h-full">
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-1.5 pb-2">
          <span className={cx("min-w-0 flex-1 truncate text-[12px] font-medium", waiting ? "text-warn" : "text-ink-2")}>{summary}</span>
          <DockButton />
          <motion.button whileTap={{ scale: 0.95 }} onClick={() => setManage(true)} className="flex h-7 items-center gap-1.5 rounded-full bg-white/[0.05] px-2.5 text-[11px] font-medium text-ink-2 ring-1 ring-white/[0.06] hover:text-ink">
            <Plug size={12} /> Manage <span className="tabular text-ink-4">{connected}</span>
          </motion.button>
        </div>
        <div className="scroll fade-y -my-1 min-h-0 flex-1 space-y-3 py-1 pr-1">
          <AskList />
          <SessionsSection onOpen={setOpen} />
          {!all.length && !history.length && (
            <div className="flex flex-col items-center gap-1.5 pt-6 text-center">
              <Bot size={20} className="text-ink-4" />
              <div className="text-[12.5px] font-semibold text-ink-2">No agents running</div>
              <div className="max-w-[320px] text-[11px] text-ink-4">Connect Claude Code, Codex, Cursor and others: their sessions, approvals and diffs show up here and in the notch.</div>
              <button onClick={() => setManage(true)} className="mt-1 rounded-full bg-ink px-3 py-1 text-[11.5px] font-semibold text-black hover:bg-white">
                Connect an agent
              </button>
            </div>
          )}
        </div>
      </div>
      <AnimatePresence>
        {detail && (
          <Sheet key="detail" title={detail.project || agentInfo(detail.source).name} onBack={() => setOpen(null)}>
            <SessionCard s={detail} />
          </Sheet>
        )}
        {manage && (
          <Sheet
            key="manage"
            title="Your agents"
            onBack={() => setManage(false)}
            right={
              <IconButton label="Re-check connections" size="sm" onClick={refresh}>
                <RefreshCw size={12} />
              </IconButton>
            }
          >
            <ConnectionsList conns={conns} refresh={refresh} />
          </Sheet>
        )}
      </AnimatePresence>
    </div>
  );
}

export const agentsModule: IslandModule = {
  id: "agents",
  title: "Agents",
  icon: Bot,
  size: { w: 640, h: 440 },
  View: AgentsView,
  // Anything waiting on your answer comes first, then the live session stack.
  useActivity: () => {
    const ask = useAskActivity();
    const sessions = useSessionActivity() ?? [];
    return ask ? [{ ...ask, key: "ask" }, ...sessions] : sessions;
  },
  description: "Live coding-agent sessions, each with its own pet, and the place to connect Claude Code, Codex, Cursor and others.",
};

/** For Settings → Notifications: every agent's connection at a glance, managed on the Agents tab. */
export function AgentConnectionsSummary() {
  const [conns, setConns] = useState<AgentConnection[]>([]);
  useEffect(() => void api.agentConnections().then(setConns), []);
  const connected = AGENTS.filter((a) => conns.find((c) => c.id === a.id)?.connected);
  const available = AGENTS.filter((a) => {
    const c = conns.find((x) => x.id === a.id);
    return c?.supported && c.detected && !c.connected;
  });
  return (
    <div className="mt-3 rounded-2xl bg-white/[0.035] p-3 ring-1 ring-white/[0.05]">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[12.5px] font-semibold">Coding agents</div>
          <div className="text-[10.5px] text-ink-3">
            {connected.length ? `${connected.length} connected` : "None connected yet"}
            {available.length ? ` · ${available.length} more found on this PC` : ""}
          </div>
        </div>
        <motion.button
          whileTap={{ y: 1 }}
          onClick={() => useIsland.getState().setActive("agents")}
          className="rounded-full bg-white/8 px-3 py-1 text-[11px] font-medium text-ink-2 hover:bg-white/12 hover:text-ink"
        >
          Manage agents →
        </motion.button>
      </div>
      {(connected.length > 0 || available.length > 0) && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {[...connected, ...available].map((a) => {
            const on = connected.includes(a);
            return (
              <span key={a.id} className={cx("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10.5px] ring-1", on ? "bg-white/6 text-ink-2 ring-white/10" : "text-ink-4 ring-white/6")}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: on ? a.color : "rgb(255 255 255 / 0.2)" }} />
                {a.name}
                {!on && <span className="text-ink-4">· not connected</span>}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

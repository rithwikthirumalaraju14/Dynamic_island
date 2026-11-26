/**
 * Answering an agent from the notch: a permission prompt (Allow / Deny / Always allow) or a
 * question with its options. The thin bar along the bottom shows how long the agent waits before
 * it asks you itself in its own window (the hook hands back after 110 s).
 */
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Check, FileCode2, ShieldCheck, Terminal, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { AgentAsk } from "../../lib/bridge";
import { play } from "../../lib/sound";
import { cx } from "../../lib/util";
import { AgentAvatar } from "../../pet/AgentAvatar";
import { agentInfo } from "../../lib/agentCatalog";
import { useAgentProfile, useAgentProfiles } from "../../state/agentProfiles";
import { answerAsk, focusSession, hostName, nextAsk, useAgents } from "../../state/agents";
import { petReact } from "../../state/buddy";
import { toast } from "../../state/toast";
import { spring } from "../../ui/primitives";

export const ASK_WAIT_MS = 110_000;

async function send(a: AgentAsk, decision: Parameters<typeof answerAsk>[1]) {
  const ok = await answerAsk(a.id, decision);
  if (!ok) return toast("It's already asking you in its own window", undefined, "bad");
  if (decision.behavior === "allow") {
    play("success");
    petReact("happy", 1600);
  } else play("tick");
}

/** Time left before the agent stops waiting for the notch, as a draining bar. */
function Countdown({ at, color }: { at: number; color: string }) {
  const left = Math.max(0, at + ASK_WAIT_MS - Date.now());
  const [go, setGo] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setGo(true));
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    <div className="absolute inset-x-3 bottom-0 h-[2px] overflow-hidden rounded-full bg-white/5">
      {/* One CSS transition for the whole wait: no per-frame work. */}
      <div className="h-full rounded-full" style={{ background: color, width: go ? "0%" : `${(left / ASK_WAIT_MS) * 100}%`, transition: go ? `width ${left}ms linear` : "none", opacity: 0.7 }} />
    </div>
  );
}

function Btn({ children, onClick, tone = "ghost", color }: { children: React.ReactNode; onClick: () => void; tone?: "ghost" | "solid" | "soft"; color?: string }) {
  return (
    <motion.button
      whileTap={{ y: 1 }}
      whileHover={{ y: -1 }}
      transition={spring}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cx(
        "flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition-colors",
        tone === "solid" ? "text-black hover:brightness-110" : tone === "soft" ? "bg-white/10 text-ink hover:bg-white/15" : "text-ink-2 hover:bg-white/8 hover:text-ink",
      )}
      style={tone === "solid" ? { background: color ?? "var(--accent)" } : undefined}
    >
      {children}
    </motion.button>
  );
}

function PermissionBody({ a }: { a: AgentAsk }) {
  return (
    <div className="mt-2.5 space-y-2">
      {a.description && a.description !== a.title && <div className="text-[11.5px] leading-snug text-ink-2">{a.description}</div>}
      {a.command && (
        <div className="flex items-start gap-2 rounded-xl bg-black/40 px-3 py-2 font-mono text-[11px] leading-relaxed text-ink ring-1 ring-white/6">
          <Terminal size={12} className="mt-[3px] shrink-0 text-ink-3" />
          <span className="line-clamp-3 break-all whitespace-pre-wrap">{a.command}</span>
        </div>
      )}
      {a.file && !a.command && (
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/7 px-2.5 py-1 text-[11px] text-ink-2">
          <FileCode2 size={11} className="shrink-0" />
          <span className="truncate">{a.file}</span>
        </span>
      )}
      {a.preview && (
        <pre className="scroll max-h-[92px] overflow-auto rounded-xl bg-black/40 px-3 py-2 font-mono text-[10.5px] leading-[1.55] ring-1 ring-white/6">
          {a.preview.split("\n").map((l, i) => (
            <div key={i} className={l.startsWith("+ ") ? "text-good" : l.startsWith("- ") ? "text-bad/85" : "text-ink-2"}>
              {l}
            </div>
          ))}
        </pre>
      )}
    </div>
  );
}

function QuestionBody({ a, picks, setPicks }: { a: AgentAsk; picks: Record<string, string[]>; setPicks: (p: Record<string, string[]>) => void }) {
  return (
    <div className="mt-2.5 space-y-3">
      {a.questions.map((q) => {
        const chosen = picks[q.question] ?? [];
        return (
          <div key={q.question}>
            <div className="mb-1.5 flex items-center gap-1.5">
              {q.header && <span className="rounded-full bg-white/8 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-ink-2 uppercase">{q.header}</span>}
              <span className="text-[12px] font-medium text-ink">{q.question}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {q.options.map((o) => {
                const on = chosen.includes(o.label);
                return (
                  <motion.button
                    key={o.label}
                    whileTap={{ y: 1 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      const next = q.multiSelect ? (on ? chosen.filter((x) => x !== o.label) : [...chosen, o.label]) : [o.label];
                      setPicks({ ...picks, [q.question]: next });
                      play("tick");
                    }}
                    className={cx(
                      "rounded-xl px-3 py-2 text-left ring-1 transition-colors",
                      on ? "bg-[var(--accent)]/16 ring-[var(--accent)]/60" : "bg-white/[0.04] ring-white/8 hover:bg-white/[0.07]",
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink">
                      <span className={cx("grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full ring-1", q.multiSelect && "rounded-[4px]", on ? "bg-[var(--accent)] ring-[var(--accent)]" : "ring-white/30")}>
                        {on && <Check size={9} strokeWidth={3.5} className="text-black" />}
                      </span>
                      <span className="truncate">{o.label}</span>
                    </div>
                    {o.description && <div className="mt-0.5 line-clamp-2 pl-5 text-[10.5px] leading-snug text-ink-3">{o.description}</div>}
                  </motion.button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function AskCard({ a }: { a: AgentAsk }) {
  const p = useAgentProfile(a.source);
  const [picks, setPicks] = useState<Record<string, string[]>>({});
  const question = a.kind === "question";
  const ready = question && a.questions.every((q) => (picks[q.question] ?? []).length > 0);
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6, transition: { duration: 0.16 } }}
      transition={spring}
      className="relative overflow-hidden rounded-2xl p-3 pb-3.5 ring-1"
      style={{ background: `color-mix(in oklab, ${p.color} 9%, #101015)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${p.color} 28%, transparent)` }}
    >
      <div className="flex items-center gap-2.5">
        <AgentAvatar pet={p.pet} color={p.color} state="waiting" size={30} still={false} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[12.5px] font-semibold">{p.name}</span>
            {a.project && <span className="truncate text-[11px] text-ink-3">· {a.project}</span>}
          </div>
          <div className="truncate text-[11.5px] font-medium text-warn">{question ? "Has a question for you" : `Wants to: ${a.title}`}</div>
        </div>
        {a.window !== 0 && (
          <button onClick={() => focusSession(a)} className="flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10.5px] text-ink-3 hover:bg-white/8 hover:text-ink" title={`Answer in ${hostName(a.host)} instead`}>
            {hostName(a.host)} <ArrowUpRight size={10} />
          </button>
        )}
        <button onClick={() => useAgents.getState().removeAsk(a.id)} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-ink-4 hover:bg-white/8 hover:text-ink" title="Hide (answer in its own window)">
          <X size={12} />
        </button>
      </div>

      {question ? <QuestionBody a={a} picks={picks} setPicks={setPicks} /> : <PermissionBody a={a} />}

      <div className="mt-3 flex items-center justify-end gap-1">
        {question ? (
          <Btn tone="solid" color={ready ? p.color : "rgb(255 255 255 / 0.2)"} onClick={() => ready && void send(a, { behavior: "allow", answers: picks })}>
            <Check size={13} strokeWidth={2.8} /> Send answer
          </Btn>
        ) : (
          <>
            <Btn onClick={() => void send(a, { behavior: "deny" })}>
              <X size={13} /> Deny
            </Btn>
            {a.canAlways && (
              <Btn tone="soft" onClick={() => void send(a, { behavior: "allow", always: true })}>
                <ShieldCheck size={13} /> Always allow
              </Btn>
            )}
            <Btn tone="solid" color={p.color} onClick={() => void send(a, { behavior: "allow" })}>
              <Check size={13} strokeWidth={2.8} /> Allow
            </Btn>
          </>
        )}
      </div>
      <Countdown at={a.at} color={p.color} />
    </motion.div>
  );
}

export function AskList() {
  const asks = useAgents((s) => s.asks);
  const list = Object.values(asks).sort((a, b) => a.at - b.at);
  return (
    <AnimatePresence initial={false}>
      {list.length > 0 && (
        <motion.div key="asks" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mb-3 space-y-2">
          <div className="px-1 text-[11.5px] font-semibold text-warn">Waiting on you</div>
          <AnimatePresence initial={false}>
            {list.map((a) => (
              <AskCard key={a.id} a={a} />
            ))}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The pill while something waits on you: Deny / Allow right there, or Answer for questions. */
export function useAskActivity() {
  const asks = useAgents((s) => s.asks);
  const overrides = useAgentProfiles((s) => s.overrides);
  const a = nextAsk(asks);
  if (!a) return null;
  const info = agentInfo(a.source);
  const pet = overrides[info.id]?.pet ?? info.pet;
  const more = Object.keys(asks).length - 1;
  const question = a.kind === "question";
  const line = question ? a.questions[0]?.question || "Has a question for you" : a.title;
  const pill = (label: React.ReactNode, onClick: (() => void) | null, solid = false) => (
    <motion.button
      whileTap={{ y: 1 }}
      onClick={(e) => {
        if (!onClick) return;
        e.stopPropagation();
        onClick();
      }}
      className={cx("flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold", solid ? "text-black hover:brightness-110" : "bg-white/10 text-ink-2 hover:bg-white/16 hover:text-ink")}
      style={solid ? { background: info.color } : undefined}
    >
      {label}
    </motion.button>
  );
  return {
    priority: 97,
    width: question ? 420 : 470,
    opens: "agents",
    left: <AgentAvatar pet={pet} color={info.color} state="waiting" size={24} />,
    center: (
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-[11px] font-semibold text-warn">
          {info.name} {question ? "asks" : "wants to"}
          {a.project ? ` · ${a.project}` : ""}
        </span>
        <span className="truncate text-[11.5px] font-medium text-ink">{line}</span>
      </span>
    ),
    right: (
      <span className="flex items-center gap-1">
        {more > 0 && <span className="mr-0.5 rounded-full bg-white/10 px-1.5 text-[10px] font-semibold text-ink-2">+{more}</span>}
        {question ? (
          // Opens the island on the question (the pill's own click).
          pill("Answer", null, true)
        ) : (
          <>
            {pill("Deny", () => void send(a, { behavior: "deny" }))}
            {pill(<><Check size={11} strokeWidth={3} /> Allow</>, () => void send(a, { behavior: "allow" }), true)}
          </>
        )}
      </span>
    ),
  };
}

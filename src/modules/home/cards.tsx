/**
 * Home's widgets: full-width cards that show the actual things (your tasks with tick boxes, what's
 * playing, your next events) and small tiles for single numbers, three to a row. One look for
 * all: a soft glass card, a small tinted icon with a sentence-case title, and room to breathe.
 */
import { AnimatePresence, motion } from "motion/react";
import { Activity, Archive, Cpu, MemoryStick, Bot, CalendarDays, Coffee, GlassWater, Link2, ListTodo, Music2, Play, Plus, ScrollText, Timer, Video } from "lucide-react";
import { useMemo } from "react";
import { api } from "../../lib/bridge";
import { play } from "../../lib/sound";
import { formatDuration } from "../../lib/util";
import { AgentAvatar } from "../../pet/AgentAvatar";
import { agentProfile, useAgentProfiles } from "../../state/agentProfiles";
import { useAgents } from "../../state/agents";
import { DAY, occurrencesBetween, startOfDay, useCalendar } from "../../state/calendar";
import { useDevices } from "../../state/devices";
import { useIsland } from "../../state/island";
import { useLive } from "../../state/live";
import { itemTitle, useStash } from "../../state/stash";
import { activeScript, startPrompter, usePrompter } from "../../state/teleprompter";
import { timerActive, timerRemaining, useTimer } from "../../state/timer";
import { selectVisible, todayProgress, useTodos } from "../../state/todos";
import { glassesToday, logWater, nextDue, takeBreak, useWellness } from "../../state/wellness";
import { softSpring } from "../../ui/primitives";
import { BatteryRing, deviceIcon } from "../bluetooth";
import { Artwork, Transport, appName } from "../media";
import { useNow } from "../timer";
import { BatteryGlyph } from "../stats";
import { Checkbox } from "../todos/Checkbox";

type Icon = React.ComponentType<{ size?: number; className?: string }>;
const go = (id: string) => useIsland.getState().setActive(id);
const time = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const MEETING = /teams\.microsoft|teams\.live|meet\.google|zoom\.us|webex/i;

const glass = {
  background: "linear-gradient(180deg, rgb(255 255 255 / 0.055), rgb(255 255 255 / 0.028))",
  boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.06), inset 0 0 0 1px rgb(255 255 255 / 0.05)",
};

function Head({ icon: I, color, title, meta }: { icon: Icon; color: string; title: string; meta?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center gap-2">
      <span className="grid h-[22px] w-[22px] place-items-center rounded-[7px]" style={{ background: `color-mix(in oklab, ${color} 22%, transparent)`, color }}>
        <I size={12} />
      </span>
      <span className="text-[12px] font-semibold text-ink-2">{title}</span>
      {meta && <span className="ml-auto text-[11px] text-ink-3">{meta}</span>}
    </div>
  );
}

export function Card({ children, onClick, className = "" }: { children: React.ReactNode; onClick?: () => void; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={softSpring}
      onClick={onClick}
      className={`group relative rounded-[18px] p-3.5 transition-[filter] duration-200 hover:brightness-[1.15] ${onClick ? "clickable active:scale-[0.995]" : ""} ${className}`}
      style={glass}
    >
      {children}
    </motion.div>
  );
}

// ───────────── full-width cards

export function MediaCard() {
  const m = useLive((s) => s.media);
  if (!m) return null;
  return (
    <Card onClick={() => go("media")}>
      <div className="flex items-center gap-3">
        <Artwork src={m.artwork} size={46} radius={12} playing={m.playing} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-ink">{m.title}</div>
          <div className="truncate text-[11.5px] text-ink-3">
            {m.artist}
            {m.artist ? " · " : ""}
            {appName(m.appId)}
          </div>
        </div>
        <div onClick={(e) => e.stopPropagation()}>
          <Transport m={m} size="sm" />
        </div>
      </div>
    </Card>
  );
}

export function TasksCard() {
  const todos = useTodos((s) => s.todos);
  const toggle = useTodos((s) => s.toggle);
  const p = todayProgress(todos);
  const next = selectVisible({ todos, view: "today", sort: "priority", showDone: false }).slice(0, 3);
  return (
    <Card onClick={() => go("agenda")}>
      <Head icon={ListTodo} color="#a594ff" title="Today" meta={p.total ? `${p.done} of ${p.total} done` : undefined} />
      {next.length ? (
        <div className="space-y-2">
          <AnimatePresence initial={false}>
            {next.map((t) => (
              <motion.div key={t.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 12 }} className="flex items-center gap-2.5">
                <span onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    size={16}
                    checked={t.done}
                    onChange={() => {
                      play("success");
                      toggle(t.id);
                    }}
                  />
                </span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">{t.title}</span>
                {t.due && t.hasTime && <span className="shrink-0 text-[10.5px] text-ink-3">{time(t.due)}</span>}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      ) : (
        <div className="text-[12px] text-ink-3">{p.total ? "All done for today. Nice." : "Nothing due today"}</div>
      )}
      {p.total > 0 && (
        <div className="mt-3 h-[3px] overflow-hidden rounded-full bg-white/[0.07]">
          <motion.div className="h-full rounded-full bg-[#a594ff]" initial={false} animate={{ width: `${(p.done / p.total) * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
        </div>
      )}
    </Card>
  );
}

export function UpNextCard() {
  const events = useCalendar((s) => s.events);
  const now = useNow(true, 30_000);
  const today = startOfDay(now);
  const next = occurrencesBetween(events, now, today + 2 * DAY)
    .filter((o) => o.end > now && (o.start < today + DAY || !o.event.allDay))
    .slice(0, 2);
  if (!next.length) return null;
  const when = (s: number, allDay: boolean) => {
    if (allDay) return s < today + DAY ? "Today" : "Tomorrow";
    if (s <= now) return "Now";
    const m = Math.round((s - now) / 60_000);
    return m < 60 ? `in ${m} min` : s < today + DAY ? time(s) : `Tomorrow ${time(s)}`;
  };
  return (
    <Card onClick={() => go("agenda")}>
      <Head icon={CalendarDays} color="#6cc4ff" title="Up next" />
      <div className="space-y-2">
        {next.map((o) => (
          <div key={o.key} className="flex items-center gap-2.5">
            <span className="h-7 w-[3px] shrink-0 rounded-full" style={{ background: o.event.color }} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12.5px] font-semibold text-ink">{o.event.title}</div>
              <div className="text-[10.5px] text-ink-3">{when(o.start, o.event.allDay)}</div>
            </div>
            {o.event.link && (
              <motion.button
                whileTap={{ scale: 0.92 }}
                onClick={(e) => {
                  e.stopPropagation();
                  void api.openUrl(o.event.link!);
                }}
                className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-ink px-3 text-[11px] font-semibold text-black hover:bg-white"
              >
                {MEETING.test(o.event.link) ? <Video size={11} /> : <Link2 size={11} />} {MEETING.test(o.event.link) ? "Join" : "Open"}
              </motion.button>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

export function AgentsCard() {
  const sessions = useAgents((s) => s.sessions);
  useAgentProfiles((s) => s.overrides);
  const list = useMemo(() => Object.values(sessions).sort((a, b) => b.lastAt - a.lastAt).slice(0, 2), [sessions]);
  if (!list.length) return null;
  return (
    <Card onClick={() => go("agents")}>
      <Head icon={Bot} color="#c4a1ff" title="Agents" />
      <div className="space-y-2">
        {list.map((s) => {
          const p = agentProfile(s.source);
          return (
            <div key={s.id} className="flex items-center gap-2.5">
              <AgentAvatar pet={p.pet} color={p.color} state={s.state} size={22} />
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">
                <b className="font-semibold text-ink">{s.project || p.name}</b> · {s.state === "done" ? "finished" : s.state === "waiting" ? "needs you" : s.detail}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function RecentCard() {
  const items = useStash((s) => s.items);
  const recent = useMemo(() => [...items].filter((i) => i.kind !== "clip").sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3), [items]);
  if (!recent.length) return null;
  return (
    <Card onClick={() => go("stash")}>
      <Head icon={Archive} color="#ff9fb8" title="Recently saved" />
      <div className="space-y-1.5">
        {recent.map((i) => (
          <div key={i.id} className="w-0 min-w-full truncate text-[12.5px] text-ink-2">
            {itemTitle(i)}
          </div>
        ))}
      </div>
    </Card>
  );
}

// ───────────── small tiles (three to a row)

function Mini({ icon: I, color, label, value, unit, action, onClick }: { icon: Icon; color: string; label: string; value: React.ReactNode; unit?: string; action?: React.ReactNode; onClick?: () => void }) {
  return (
    <Card onClick={onClick} className="!p-3">
      <div className="flex items-center gap-1.5">
        <span className="grid h-5 w-5 place-items-center rounded-[6px]" style={{ background: `color-mix(in oklab, ${color} 22%, transparent)`, color }}>
          <I size={11} />
        </span>
        <span className="truncate text-[11px] font-medium text-ink-3">{label}</span>
      </div>
      <div className="mt-2.5 flex items-center gap-1.5">
        <span className="tabular truncate text-[17px] leading-none font-semibold text-ink">{value}</span>
        {unit && <span className="text-[10.5px] text-ink-3">{unit}</span>}
        {action && <span className="ml-auto">{action}</span>}
      </div>
    </Card>
  );
}

function Round({ onClick, color, label, children }: { onClick: () => void; color: string; label: string; children: React.ReactNode }) {
  return (
    <motion.button
      whileHover={{ scale: 1.08 }}
      whileTap={{ scale: 0.88 }}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      title={label}
      className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-black"
      style={{ background: color }}
    >
      {children}
    </motion.button>
  );
}

export function FocusMini() {
  const t = useTimer();
  const active = timerActive(t);
  const now = useNow(active && t.running, 500);
  return (
    <Mini
      icon={Timer}
      color="#5ee6c1"
      label="Focus"
      value={active ? formatDuration(timerRemaining(t, now)) : t.focusMin}
      unit={active ? undefined : "min"}
      onClick={() => go("timer")}
      action={
        !active && (
          <Round onClick={() => t.start(t.focusMin, "Focus")} color="#5ee6c1" label="Start focus">
            <Play size={10} fill="currentColor" className="translate-x-[1px]" />
          </Round>
        )
      }
    />
  );
}

/** CPU, memory and battery, plus your Bluetooth device's battery when one is connected. */
export function StatsMini() {
  const s = useLive((x) => x.stats);
  const devices = useDevices((x) => x.devices);
  const bt = useMemo(() => devices.find((x) => x.connected && x.battery !== null) ?? devices.find((x) => x.connected), [devices]);
  if (!s) return null;
  const ram = Math.round((s.memUsed / Math.max(1, s.memTotal)) * 100);
  const stat = (icon: React.ReactNode, v: string, title: string, onClick?: () => void) => (
    <span
      className="tabular flex min-w-0 items-center gap-1.5"
      title={title}
      onClick={
        onClick &&
        ((e) => {
          e.stopPropagation();
          onClick();
        })
      }
    >
      <span className="shrink-0 text-ink-3">{icon}</span>
      <span className="truncate text-[15px] leading-none font-semibold text-ink">{v}</span>
    </span>
  );
  return (
    <Card onClick={() => go("stats")} className="!p-3">
      <div className="flex items-center gap-1.5">
        <span className="grid h-5 w-5 place-items-center rounded-[6px]" style={{ background: "color-mix(in oklab, #ffbd85 22%, transparent)", color: "#ffbd85" }}>
          <Activity size={11} />
        </span>
        <span className="truncate text-[11px] font-medium text-ink-3">System</span>
      </div>
      <div className={`mt-2.5 grid gap-2 ${bt ? "grid-cols-4" : "grid-cols-3"}`}>
        {stat(<Cpu size={13} />, `${Math.round(s.cpu)}%`, "CPU")}
        {stat(<MemoryStick size={13} />, `${ram}%`, "Memory")}
        {s.battery.present && stat(<BatteryGlyph b={s.battery} width={17} />, `${s.battery.percent}%`, s.battery.plugged ? "Battery · charging" : "Battery")}
        {bt && stat(<BatteryRing level={bt.battery} size={18} icon={deviceIcon(bt)} />, bt.battery !== null ? `${bt.battery}%` : "On", bt.name, () => go("bluetooth"))}
      </div>
    </Card>
  );
}

export function WaterMini() {
  const s = useWellness();
  return (
    <Mini
      icon={GlassWater}
      color="#6cc4ff"
      label="Water"
      value={glassesToday(s)}
      unit={`/ ${s.water.goal}`}
      onClick={() => go("wellness")}
      action={
        <Round onClick={() => (logWater(1), play("pop"))} color="#6cc4ff" label="Add a glass">
          <Plus size={11} strokeWidth={3} />
        </Round>
      }
    />
  );
}

export function BreaksMini() {
  const s = useWellness();
  const now = useNow(s.break.enabled, 30_000);
  if (!s.break.enabled) return null;
  const left = Math.max(0, nextDue(s, "break") - now);
  return (
    <Mini
      icon={Coffee}
      color="#ffbd85"
      label="Next break"
      value={left < 60_000 ? "Now" : Math.round(left / 60_000)}
      unit={left < 60_000 ? undefined : "min"}
      onClick={() => go("wellness")}
      action={
        <Round onClick={() => (takeBreak(), play("success"))} color="#ffbd85" label="I took a break">
          <Play size={10} fill="currentColor" />
        </Round>
      }
    />
  );
}

export function PrompterMini() {
  const s = usePrompter();
  return (
    <Mini
      icon={ScrollText}
      color="#f5d27a"
      label="Prompter"
      value={<span className="block truncate text-[13px] leading-tight">{activeScript(s)?.title || "No script"}</span>}
      onClick={() => go("prompter")}
      action={
        <Round onClick={startPrompter} color="#f5d27a" label="Start reading">
          <Play size={10} fill="currentColor" className="translate-x-[1px]" />
        </Round>
      }
    />
  );
}

export { Music2 };

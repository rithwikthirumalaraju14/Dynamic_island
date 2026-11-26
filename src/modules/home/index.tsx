import { motion, Reorder } from "motion/react";
import { Activity, Archive, Bluetooth, Bot, CalendarDays, Check, Coffee, GlassWater, GripVertical, PawPrint, ScrollText, SlidersHorizontal, Video } from "lucide-react";
import { ChevronRight, Home, ListTodo, Music2, Play, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { play } from "../../lib/sound";
import { useIsland } from "../../state/island";
import { usePet } from "../../state/pet";
import { useTodos } from "../../state/todos";
import { Pet } from "../../pet/Pet";
import { HomeSpot, NAP_WALK, useNapAtHome } from "../../pet/HomeSpot";
import { AgentsCard, BreaksMini, FocusMini, MediaCard, PrompterMini, RecentCard, StatsMini, TasksCard, UpNextCard, WaterMini } from "./cards";
import { Button, Toggle, softSpring } from "../../ui/primitives";
import { DEFAULT_HOME, useSettings, type HomeLayout, type HomeWidgetId } from "../../state/settings";
import { useAgents } from "../../state/agents";
import { AgentAvatar } from "../../pet/AgentAvatar";
import { agentProfile, useAgentProfiles } from "../../state/agentProfiles";
import { useNow } from "../timer";
import { useStash } from "../../state/stash";
import { DAY, occurrencesBetween, startOfDay, useCalendar } from "../../state/calendar";
import { useDevices } from "../../state/devices";
import { api } from "../../lib/bridge";
import { useCurrentWorkspace } from "../../state/workspaces";
import { WorkspaceDot } from "../../ui/workspaces";
import type { IslandModule } from "../types";

function greeting(h: number) {
  if (h < 5) return "Up late";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  if (h < 21) return "Good evening";
  return "Good night";
}

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const name = usePet((s) => s.name);
  const home = useSettings((s) => s.home);
  const petEnabled = useSettings((s) => s.petEnabled);
  const time = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: !home.clock24 });
  const [hm, ampm] = time.split(" ");
  return (
    <div>
      {home.greeting && (
        <div className="text-[11.5px] font-medium text-ink-3">
          {greeting(now.getHours())}
          {petEnabled && (
            <>
              {" · "}
              <span className="text-ink-2">{name}</span> says hi
            </>
          )}
        </div>
      )}
      <div className="flex items-baseline gap-1.5">
        <span className="tabular font-display text-[44px] leading-[1.05] font-semibold tracking-tight">{hm}</span>
        {ampm && <span className="text-[14px] font-medium text-ink-3">{ampm}</span>}
      </div>
      {home.showDate && <div className="text-[12.5px] text-ink-2">{now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div>}
      <DayGlance />
      <WorkspaceGlance />
    </div>
  );
}

/** Under the date: the day at a glance, each part opening its tab. */
function DayGlance() {
  const todos = useTodos((s) => s.todos);
  const events = useCalendar((s) => s.events);
  const devices = useDevices((s) => s.devices);
  const open = useIsland((s) => s.setActive);
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const due = todos.filter((t) => !t.done && t.due !== undefined && t.due < today + DAY);
  const overdue = due.filter((t) => t.due! < today).length;
  const upcoming = occurrencesBetween(events, now, today + DAY).filter((o) => o.end > now);
  const buds = devices.find((d) => d.connected && d.battery !== null);
  const chips: { key: string; icon: React.ReactNode; text: string; warn?: boolean; to: string }[] = [];
  chips.push(
    overdue
      ? { key: "t", icon: <ListTodo size={11} />, text: `${overdue} overdue`, warn: true, to: "agenda" }
      : { key: "t", icon: <ListTodo size={11} />, text: due.length ? `${due.length} task${due.length > 1 ? "s" : ""} today` : "No tasks due", to: "agenda" },
  );
  chips.push({ key: "e", icon: <CalendarDays size={11} />, text: upcoming.length ? `${upcoming.length} event${upcoming.length > 1 ? "s" : ""} left` : "Free day", to: "agenda" });
  if (buds) chips.push({ key: "b", icon: <Bluetooth size={11} />, text: `${buds.name.split(" ").slice(0, 2).join(" ")} ${buds.battery}%`, warn: buds.battery! <= 15, to: "bluetooth" });
  return (
    <div className="mt-2.5 flex flex-wrap gap-1">
      {chips.map((c) => (
        <motion.button
          key={c.key}
          whileTap={{ scale: 0.94 }}
          onClick={() => open(c.to)}
          className={`flex h-6 items-center gap-1 rounded-full px-2 text-[10.5px] font-medium transition-colors ${c.warn ? "bg-bad/12 text-bad hover:bg-bad/18" : "bg-white/[0.05] text-ink-2 hover:bg-white/[0.09] hover:text-ink"}`}
        >
          {c.icon}
          {c.text}
        </motion.button>
      ))}
    </div>
  );
}

function WorkspaceGlance() {
  const ws = useCurrentWorkspace();
  const docs = useStash((s) => s.items.filter((i) => i.kind === "note" && (!ws || i.workspaceId === ws.id)).length);
  if (!ws) return null;
  return (
    <motion.button
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ x: 2 }}
      whileTap={{ scale: 0.96 }}
      onClick={() => {
        useIsland.getState().setActive("docs");
      }}
      className="mt-2 flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-0.5 text-[11px] text-ink-2 hover:bg-white/6"
      style={{ boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${ws.color} 35%, transparent)` }}
    >
      <WorkspaceDot ws={ws} size={18} />
      <span className="font-semibold text-ink">{ws.name}</span>
      <span className="text-ink-3">· {docs} docs</span>
      <ChevronRight size={11} className="text-ink-4" />
    </motion.button>
  );
}

function HomePet() {
  const out = usePet((s) => s.out);
  const name = usePet((s) => s.name);
  if (!out) return <Pet size={112} roam={210} />;
  return (
    <div className="flex h-[94px] flex-col items-center justify-center text-center">
      <motion.span initial={{ scale: 0.6 }} animate={{ scale: 1 }} className="text-ink-3">
        <PawPrint size={20} />
      </motion.span>
      <span className="text-[11px] text-ink-3">{name} is out exploring</span>
    </div>
  );
}

/** The pet's name under it on Home; opens the Pet room. */
function PetNameTag({ onClick }: { onClick: () => void }) {
  const name = usePet((s) => s.name);
  const level = usePet((s) => s.level);
  return (
    <button onClick={onClick} title="Open the Pet room" className="group flex max-w-[118px] items-center gap-1 rounded-full bg-white/[0.06] py-0.5 pr-1.5 pl-2.5 text-[11px] ring-1 ring-white/[0.06] transition-colors hover:bg-white/[0.1]">
      <span className="truncate font-semibold text-ink">{name}</span>
      <span className="shrink-0 text-ink-4">Lv {level}</span>
      <ChevronRight size={11} className="shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5 group-hover:text-ink-2" />
    </button>
  );
}

function NowCard() {
  const sessions = useAgents((s) => s.sessions);
  const events = useCalendar((s) => s.events);
  const todos = useTodos((s) => s.todos);
  const open = useIsland((s) => s.setActive);
  const now = useNow(true, 30_000);
  useAgentProfiles((s) => s.overrides);

  const waiting = Object.values(sessions).find((s) => s.state === "waiting");
  const nextEvent = occurrencesBetween(events, now - 5 * 60_000, now + 60 * 60_000).find((o) => !o.event.allDay && o.end > now);
  const today = startOfDay(now);
  const open_ = todos.filter((t) => !t.done && t.due !== undefined);
  // Soonest timed task in the next 3 hours, else the oldest overdue one, else one due today.
  const nextTask =
    open_.filter((t) => t.hasTime && t.due! > now - 30 * 60_000 && t.due! < now + 3 * 3_600_000).sort((a, b) => a.due! - b.due!)[0] ??
    open_.filter((t) => t.due! < today).sort((a, b) => a.due! - b.due!)[0] ??
    open_.filter((t) => t.due! >= today && t.due! < today + DAY)[0];
  const until = (t: number) => {
    const m = Math.round((t - now) / 60_000);
    return m <= 0 ? "now" : m < 60 ? `in ${m} min` : new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  };

  let body: { tone: string; icon: React.ReactNode; title: string; sub: string; action?: { label: string; icon?: React.ReactNode; run: () => void }; opens: string } | null = null;
  if (waiting) {
    const p = agentProfile(waiting.source);
    body = { tone: "#ffc94a", icon: <AgentAvatar pet={p.pet} color={p.color} state="waiting" size={34} />, title: `${p.name} needs you`, sub: waiting.message || waiting.project, opens: "agents", action: { label: "Answer", run: () => open("agents") } };
  } else if (nextEvent) {
    const link = nextEvent.event.link;
    body = {
      tone: nextEvent.event.color,
      icon: <CalendarDays size={18} />,
      title: nextEvent.event.title,
      sub: now >= nextEvent.start ? "Happening now" : `Starts ${until(nextEvent.start)}`,
      opens: "agenda",
      action: link ? { label: /teams|meet\.google|zoom|webex/i.test(link) ? "Join" : "Open", icon: <Video size={12} />, run: () => void api.openUrl(link) } : undefined,
    };
  } else if (nextTask) {
    const overdue = nextTask.due! < today;
    body = { tone: overdue ? "#ff7a7a" : "var(--accent)", icon: <ListTodo size={18} />, title: nextTask.title, sub: overdue ? `Overdue since ${new Date(nextTask.due!).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : nextTask.hasTime ? `Due ${until(nextTask.due!)}` : "Due today", opens: "todos", action: { label: "Done", icon: <Check size={12} strokeWidth={3} />, run: () => (useTodos.getState().toggle(nextTask.id), play("success")) } };
  }
  if (!body) return null;
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={softSpring}
      onClick={() => open(body!.opens)}
      className="clickable relative flex items-center gap-3 overflow-hidden rounded-2xl p-3 active:scale-[0.99]"
      style={{ background: `linear-gradient(120deg, color-mix(in oklab, ${body.tone} 20%, transparent), color-mix(in oklab, ${body.tone} 6%, transparent))`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${body.tone} 28%, transparent)` }}
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ color: body.tone, background: "rgb(0 0 0 / 0.22)" }}>
        {body.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] leading-tight font-semibold text-ink">{body.title}</span>
        <span className="block truncate text-[11.5px] text-ink-2">{body.sub}</span>
      </span>
      {body.action && (
        <motion.button
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation();
            body!.action!.run();
          }}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold text-black hover:brightness-110"
          style={{ background: body.tone }}
        >
          {body.action.icon} {body.action.label}
        </motion.button>
      )}
    </motion.div>
  );
}

/** `module`: the tab a widget belongs to; when that tab is turned off, so is the widget. */
const WIDGETS: Record<HomeWidgetId, { label: string; icon: React.ReactNode; module?: string; half?: boolean; View: () => React.ReactNode }> = {
  now: { label: "Right now (the one thing that matters)", icon: <Play size={13} />, View: NowCard },
  media: { label: "Now playing", icon: <Music2 size={13} />, module: "media", View: MediaCard },
  calendar: { label: "Up next", icon: <CalendarDays size={13} />, module: "calendar", View: UpNextCard },
  tasks: { label: "Today's tasks", icon: <ListTodo size={13} />, module: "todos", View: TasksCard },
  focus: { label: "Focus timer", icon: <Timer size={13} />, module: "timer", half: true, View: FocusMini },
  stats: { label: "System & Bluetooth", icon: <Activity size={13} />, module: "stats", View: StatsMini },
  water: { label: "Water", icon: <GlassWater size={13} />, module: "wellness", half: true, View: WaterMini },
  breaks: { label: "Next break", icon: <Coffee size={13} />, module: "wellness", half: true, View: BreaksMini },
  prompter: { label: "Teleprompter", icon: <ScrollText size={13} />, module: "prompter", half: true, View: PrompterMini },
  agents: { label: "Agent sessions", icon: <Bot size={13} />, module: "agents", View: AgentsCard },
  recent: { label: "Last saved", icon: <Archive size={13} />, module: "stash", View: RecentCard },
};

function HomeEditor({ onDone }: { onDone: () => void }) {
  const { home, set, disabledModules } = useSettings();
  const patch = (p: Partial<HomeLayout>) => set({ home: { ...home, ...p } });
  // Display options as chips that light up when on.
  const opt = (label: string, key: "greeting" | "showDate" | "showPet" | "clock24") => (
    <motion.button
      whileTap={{ scale: 0.95 }}
      role="switch"
      aria-checked={home[key]}
      onClick={() => patch({ [key]: !home[key] })}
      className={`flex h-7 items-center justify-center gap-1 rounded-full text-[11px] font-medium whitespace-nowrap ring-1 transition-colors ${
        home[key] ? "bg-[var(--accent)]/16 text-ink ring-[var(--accent)]/45" : "bg-white/[0.04] text-ink-3 ring-white/[0.06] hover:text-ink-2"
      }`}
    >
      {home[key] && <Check size={11} strokeWidth={3} className="text-[var(--accent-ink)]" />}
      {label}
    </motion.button>
  );
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex h-full min-w-0 flex-1 flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[12.5px] font-semibold">Customize Home</span>
        <div className="flex gap-1">
          <Button size="sm" tone="ghost" onClick={() => set({ home: DEFAULT_HOME })}>
            Reset
          </Button>
          <Button size="sm" tone="accent" onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
      <div className="grid auto-cols-fr grid-flow-col gap-1.5">
        {opt("Greeting", "greeting")}
        {opt("Date", "showDate")}
        {useSettings.getState().petEnabled && opt("Pet", "showPet")}
        {opt("24-hour", "clock24")}
      </div>
      <div className="px-1 text-[10.5px] text-ink-4">Drag to reorder · toggle to show</div>
      <Reorder.Group axis="y" values={home.widgets.map((w) => w.id)} onReorder={(ids) => patch({ widgets: ids.map((id) => home.widgets.find((w) => w.id === id)!) })} className="scroll min-h-0 flex-1 space-y-1 pr-1">
        {home.widgets.map((w) => {
          const off = !!WIDGETS[w.id].module && disabledModules.includes(WIDGETS[w.id].module!);
          const on = w.on && !off;
          return (
            <Reorder.Item
              key={w.id}
              value={w.id}
              whileDrag={{ scale: 1.03, boxShadow: "0 10px 26px rgba(0,0,0,0.5)" }}
              className="flex cursor-grab items-center gap-2.5 rounded-xl bg-white/[0.045] px-2.5 py-1.5 active:cursor-grabbing"
            >
              <GripVertical size={13} className="text-ink-4" />
              <span className={on ? "text-[var(--accent-ink)]" : "text-ink-4"}>{WIDGETS[w.id].icon}</span>
              <span className={`flex-1 truncate text-[12px] ${on ? "text-ink" : "text-ink-3"}`}>
                {WIDGETS[w.id].label}
                {off && <span className="ml-1.5 text-[10.5px] text-ink-4">· its tab is off in Modules</span>}
              </span>
              {!off && <Toggle checked={w.on} onChange={(v) => patch({ widgets: home.widgets.map((x) => (x.id === w.id ? { ...x, on: v } : x)) })} label={WIDGETS[w.id].label} />}
            </Reorder.Item>
          );
        })}
      </Reorder.Group>
    </motion.div>
  );
}

/**
 * Turns the widget order into rows: big widgets get a row each, and the small ones are
 * gathered into shared rows of up to three equal tiles, placed where the first one sits.
 */
function packWidgets(ids: HomeWidgetId[]) {
  const small = ids.filter((id) => WIDGETS[id].half);
  const groups: HomeWidgetId[][] = [];
  for (let i = 0; i < small.length; i += 3) groups.push(small.slice(i, i + 3));
  const rows: HomeWidgetId[][] = [];
  for (const id of ids) {
    if (!WIDGETS[id].half) rows.push([id]);
    else {
      const g = groups.find((g) => g[0] === id);
      if (g) rows.push(g);
    }
  }
  return rows;
}

function HomeView() {
  const openPet = useIsland((s) => s.setActive);
  const home = useSettings((s) => s.home);
  const petEnabled = useSettings((s) => s.petEnabled);
  const showPet = home.showPet && petEnabled;
  const napping = useNapAtHome();
  const [editing, setEditing] = useState(false);
  const disabledModules = useSettings((s) => s.disabledModules);
  const rows = home.widgets.filter((w) => w.on && !(WIDGETS[w.id].module && disabledModules.includes(WIDGETS[w.id].module!))).map((w) => w.id);
  const customize = (
    <button
      onClick={() => setEditing(true)}
      className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] text-ink-4 transition-colors hover:bg-white/6 hover:text-ink-2"
    >
      <SlidersHorizontal size={11} /> Customize
    </button>
  );
  return (
    <div className="flex h-full gap-3">
      <div className={`relative flex w-[220px] shrink-0 flex-col ${showPet ? "justify-between" : "justify-center"}`}>
        <div>
          <Clock />
          {!showPet && <div className="mt-2 -ml-2">{customize}</div>}
        </div>
        {showPet && (
          <div className="relative flex items-end justify-center pb-5">
            <HomeSpot className="absolute bottom-[24px] -left-3 h-[96px] w-[112px]" />
            <div className="absolute bottom-6 h-3 w-28 rounded-[50%] bg-[var(--accent)]/18" />
            <motion.div animate={napping ? { x: -50, y: -6, scale: 0.8 } : { x: 0, y: 0, scale: 1 }} transition={NAP_WALK} style={{ originY: 1 }}>
              <HomePet />
            </motion.div>
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between">
              {customize}
              <PetNameTag onClick={() => openPet("pet")} />
            </div>
          </div>
        )}
      </div>
      {editing ? (
        <HomeEditor onDone={() => setEditing(false)} />
      ) : (
        <div className="scroll fade-y -my-1 flex min-h-0 min-w-0 flex-1 flex-col gap-2 py-1 pr-0.5">
          {/* Stacked cards; small tiles gather three to a row where the first of them sits. */}
          {packWidgets(rows).map((row, i) => (
            <motion.div
              key={row.join("+")}
              layout="position"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { ...softSpring, delay: i * 0.04 } }}
              className="flex w-full min-w-0 shrink-0 gap-2 empty:hidden [&>*]:min-w-0 [&>*]:flex-1 [&>*]:basis-0"
            >
              {row.map((id) => {
                const W = WIDGETS[id];
                return <W.View key={id} />;
              })}
            </motion.div>
          ))}
          {rows.length === 0 && (
            <button onClick={() => setEditing(true)} className="rounded-2xl border border-dashed border-white/12 py-6 text-[12px] text-ink-3 hover:text-ink-2">
              Add widgets to your Home
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export const homeModule: IslandModule = {
  id: "home",
  title: "Home",
  icon: Home,
  size: { w: 640, h: 344 },
  View: HomeView,
  description: "Your dashboard — clock, pet, and the widgets you choose. Hover it and press Customize.",
};

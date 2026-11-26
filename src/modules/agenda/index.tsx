/**
 * Agenda: today as one timeline (events at their times, tasks due today in between), then the
 * next few days. One box adds either a task or an event.
 */
import { AnimatePresence, motion } from "motion/react";
import { CalendarClock, CalendarDays, Flag, Link2, ListTodo, MapPin, Plus, Redo2, Repeat as RepeatIcon, Video } from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../../lib/bridge";
import { parseQuickAdd } from "../../lib/quickAdd";
import { play } from "../../lib/sound";
import { cx } from "../../lib/util";
import { DAY, EVENT_COLORS, addEvent, occurrencesBetween, startOfDay, useCalendar, type Occurrence } from "../../state/calendar";
import { useIsland } from "../../state/island";
import { useTodos, type Todo } from "../../state/todos";
import { inWorkspace, useWorkspaces } from "../../state/workspaces";
import { Segmented } from "../../ui/primitives";
import { useNow } from "../timer";
import { Checkbox } from "../todos/Checkbox";
import { PRIORITY } from "../todos";
import { EventDelete, EventDetails, ScopeDialog, TaskDelete, openEvent, openTask, showDetails } from "../calendar/actions";
import type { IslandModule } from "../types";

const time = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const MEETING = /teams\.microsoft|teams\.live|meet\.google|zoom\.us|webex/i;

type Entry = { kind: "event"; at: number; anytime: boolean; o: Occurrence } | { kind: "task"; at: number; anytime: boolean; t: Todo };

/** Events and tasks for [from, to), sorted: anytime first, then by time. */
function useEntries(from: number, to: number, withOverdue: boolean) {
  const events = useCalendar((s) => s.events);
  const todos = useTodos((s) => s.todos);
  const ws = useWorkspaces((s) => s.current);
  return useMemo(() => {
    const out: Entry[] = occurrencesBetween(events, from, to).map((o) => ({ kind: "event", at: o.start, anytime: o.event.allDay, o }));
    todos
      .filter((t) => !t.done && t.due !== undefined && inWorkspace(t.workspaceId, ws) && (t.due < to && (withOverdue || t.due >= from)))
      .forEach((t) => out.push({ kind: "task", at: Math.max(t.due!, from), anytime: !t.hasTime || t.due! < from, t }));
    return out.sort((a, b) => Number(b.anytime) - Number(a.anytime) || a.at - b.at);
  }, [events, todos, ws, from, to, withOverdue]);
}

function EventLine({ o, compact }: { o: Occurrence; compact?: boolean }) {
  const now = Date.now();
  const live = now >= o.start && now < o.end;
  const link = o.event.link;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => showDetails(o)}
      onKeyDown={(e) => e.key === "Enter" && showDetails(o)}
      title="Click for details"
      className={cx("group flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-white/[0.05]", now >= o.end && "opacity-50 hover:opacity-100")}
    >
      <span className="flex w-[15px] shrink-0 justify-center">
        <span className="h-6 w-[3px] rounded-full" style={{ background: o.event.color }} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={cx("truncate font-medium text-ink", compact ? "text-[11.5px]" : "text-[12.5px]")}>{o.event.title}</span>
          {live && <span className="rounded-full bg-good/15 px-1.5 text-[9px] font-semibold text-good">Now</span>}
        </span>
        {!compact && (
          <span className="flex items-center gap-1.5 text-[10.5px] text-ink-3">
            {o.event.allDay ? "All day" : `${time(o.start)} – ${time(o.end)}`}
            {o.event.repeat !== "none" && <RepeatIcon size={9} />}
            {o.event.location && (
              <span className="flex min-w-0 items-center gap-0.5 truncate">
                <MapPin size={9} className="shrink-0" /> {o.event.location}
              </span>
            )}
          </span>
        )}
      </span>
      {link && (
        <motion.button
          whileTap={{ scale: 0.92 }}
          onClick={(e) => (e.stopPropagation(), void api.openUrl(link))}
          className="flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold text-black hover:brightness-110"
          style={{ background: o.event.color }}
        >
          {MEETING.test(link) ? <Video size={10} /> : <Link2 size={10} />} {MEETING.test(link) ? "Join" : "Open"}
        </motion.button>
      )}
      <EventDelete o={o} className="opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100" />
    </div>
  );
}

function TaskLine({ t, compact, overdue }: { t: Todo; compact?: boolean; overdue?: boolean }) {
  const toggle = useTodos((s) => s.toggle);
  const update = useTodos((s) => s.update);
  // "Not today": the same time tomorrow (or tomorrow, if it has no time).
  const tomorrow = () => {
    const d = new Date(Math.max(t.due ?? Date.now(), startOfDay(Date.now())));
    if (!t.hasTime) d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + 1);
    update(t.id, { due: d.getTime(), remindedAt: undefined });
    play("tick");
  };
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => openTask(t.id)}
      onKeyDown={(e) => e.key === "Enter" && openTask(t.id)}
      title="Click to edit"
      className="group flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-white/[0.05]"
    >
      <span className="grid w-[15px] shrink-0 place-items-center" onClick={(e) => e.stopPropagation()}>
        <Checkbox
          size={15}
          checked={t.done}
          onChange={() => {
            play("success");
            toggle(t.id);
          }}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx("flex items-center gap-1 truncate text-ink-2", compact ? "text-[11.5px]" : "text-[12.5px]")}>
          <span className="truncate">{t.title}</span>
          {t.repeat && <RepeatIcon size={10} className="shrink-0 text-ink-4" aria-label={`Repeats ${t.repeat}`} />}
        </span>
        {!compact && (overdue || t.hasTime) && <span className={cx("block text-[10.5px]", overdue ? "text-bad" : "text-ink-3")}>{overdue ? "Overdue" : time(t.due!)}</span>}
      </span>
      {t.priority > 0 && <Flag size={12} className="shrink-0" style={{ color: PRIORITY[t.priority].color }} fill={PRIORITY[t.priority].color} aria-label={`${PRIORITY[t.priority].label} priority`} />}
      <span className="flex items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        <button
          onClick={(e) => {
            e.stopPropagation();
            tomorrow();
          }}
          className="grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink"
          title="Move to tomorrow"
          aria-label="Move to tomorrow"
        >
          <Redo2 size={12} />
        </button>
        <TaskDelete id={t.id} />
      </span>
    </div>
  );
}

/** One box for both: "Standup 10am" as an event, "Send report fri" as a task. */
function AddBox({ day }: { day: number }) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"task" | "event">("task");
  const quickAdd = useTodos((s) => s.quickAdd);
  const parsed = text.trim() ? parseQuickAdd(text) : null;
  const submit = () => {
    const t = text.trim();
    if (!t) return;
    if (kind === "task") quickAdd(t);
    else {
      const p = parseQuickAdd(t);
      const base = p.due ?? day;
      const next = new Date();
      next.setMinutes(next.getMinutes() < 30 ? 30 : 60, 0, 0);
      const start = p.hasTime ? base : startOfDay(base) === startOfDay(Date.now()) ? next.getTime() : startOfDay(base) + 9 * 3_600_000;
      addEvent({ title: p.title || t, start, end: start + 30 * 60_000, allDay: false, repeat: p.repeat ?? "none", remind: [10], color: EVENT_COLORS[0] });
    }
    play("success");
    setText("");
  };
  const hint =
    parsed && (parsed.due || kind === "event")
      ? kind === "event"
        ? parsed.due && parsed.hasTime
          ? `Event · ${new Date(parsed.due).toLocaleDateString(undefined, { weekday: "short" })} ${time(parsed.due)}`
          : "Event · next half hour (add a time like 10am)"
        : `Task · due ${new Date(parsed.due!).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}${parsed.hasTime ? ` ${time(parsed.due!)}` : ""}${parsed.priority ? ` · ${PRIORITY[parsed.priority].label}` : ""}`
      : parsed?.priority && kind === "task"
        ? `Task · ${PRIORITY[parsed.priority].label} priority`
        : null;
  return (
    <div className="flex h-9 items-center gap-2 rounded-xl bg-white/[0.045] pr-1 pl-3 transition focus-within:bg-white/[0.07] focus-within:ring-1 focus-within:ring-[var(--accent)]/45">
      <Plus size={15} className="shrink-0 text-ink-3" />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
          if (e.key === "Escape" && text) {
            e.stopPropagation();
            setText("");
          }
        }}
        placeholder={kind === "task" ? "Add a task…  try “Send the report fri !high”" : "Add an event…  try “Standup tomorrow 10am”"}
        className="h-full min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-ink-4"
      />
      <AnimatePresence>
        {hint && (
          <motion.span initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="hidden shrink-0 text-[10.5px] text-[var(--accent-ink)] sm:block">
            {hint}
          </motion.span>
        )}
      </AnimatePresence>
      <Segmented
        id="agenda-kind"
        value={kind}
        onChange={setKind}
        options={[
          { value: "task", label: <span className="flex items-center gap-1"><ListTodo size={11} /> Task</span> },
          { value: "event", label: <span className="flex items-center gap-1"><CalendarDays size={11} /> Event</span> },
        ]}
      />
    </div>
  );
}

function AgendaView() {
  const now = useNow(true, 30_000);
  const today = startOfDay(now);
  const todayEntries = useEntries(today, today + DAY, true);
  const upcoming = useEntries(today + DAY, today + 7 * DAY, false);
  const days = useMemo(() => {
    const m = new Map<number, Entry[]>();
    upcoming.forEach((e) => m.set(startOfDay(e.at), [...(m.get(startOfDay(e.at)) ?? []), e]));
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [upcoming]);
  // Where "now" falls among today's timed entries.
  const nowIndex = todayEntries.findIndex((e) => !e.anytime && e.at > now);
  const events = todayEntries.filter((e) => e.kind === "event").length;
  const tasks = todayEntries.length - events;

  const line = (e: Entry, compact = false) =>
    e.kind === "event" ? <EventLine key={e.o.key} o={e.o} compact={compact} /> : <TaskLine key={e.t.id} t={e.t} compact={compact} overdue={!compact && e.t.due! < today} />;

  return (
    <div className="relative flex h-full flex-col gap-2">
      <EventDetails onEdit={openEvent} />
      <ScopeDialog />
      <div className="flex items-baseline gap-2 px-1">
        <span className="text-[13px] font-semibold">{new Date(now).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</span>
        <span className="text-[11px] text-ink-3">
          {events || tasks ? [events && `${events} event${events > 1 ? "s" : ""}`, tasks && `${tasks} task${tasks > 1 ? "s" : ""}`].filter(Boolean).join(" · ") : "A clear day"}
        </span>
        <button onClick={() => useIsland.getState().setActive("calendar")} className="ml-auto flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] text-ink-3 hover:bg-white/6 hover:text-ink">
          <CalendarClock size={11} /> Calendar
        </button>
      </div>
      <AddBox day={today} />
      <div className="-mt-1 px-1 text-[10px] text-ink-4">Click anything for details · hover for delete · try “Gym every monday 7am”</div>
      <div className="scroll fade-y -mx-1 min-h-0 flex-1 space-y-3 px-1 py-1">
        <section>
          {todayEntries.length ? (
            <div className="space-y-0.5">
              {todayEntries.map((e, i) => (
                <div key={e.kind === "event" ? e.o.key : e.t.id}>
                  {i === nowIndex && (
                    <div className="my-1 flex items-center gap-2 px-2" aria-hidden>
                      <span className="text-[9.5px] font-semibold tracking-wide text-[var(--accent-ink)] uppercase">Now · {time(now)}</span>
                      <span className="h-px flex-1 bg-[var(--accent)]/40" />
                    </div>
                  )}
                  {line(e)}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/8 py-5 text-center text-[11.5px] text-ink-3">Nothing planned today · add a task or an event above</div>
          )}
        </section>
        {days.length > 0 && (
          <section>
            <div className="px-1 pb-1 text-[11px] font-semibold text-ink-3">Next days</div>
            <div className="space-y-2">
              {days.map(([d, list]) => (
                <div key={d} className="flex gap-2">
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      useCalendar.getState().set({ selected: d, view: "day" });
                      useIsland.getState().setActive("calendar");
                    }}
                    title="Open this day"
                    className="flex w-11 shrink-0 flex-col items-center rounded-xl py-1 text-ink-3 transition-colors hover:bg-white/6 hover:text-ink"
                  >
                    <span className="text-[9.5px] font-semibold uppercase">{new Date(d).toLocaleDateString(undefined, { weekday: "short" })}</span>
                    <span className="tabular text-[14px] leading-tight font-semibold text-ink-2">{new Date(d).getDate()}</span>
                  </motion.button>
                  <div className="min-w-0 flex-1 space-y-0.5">{list.map((e) => line(e, true))}</div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export const agendaModule: IslandModule = {
  id: "agenda",
  title: "Agenda",
  icon: CalendarClock,
  size: { w: 640, h: 420 },
  View: AgendaView,
  description: "Today's events and tasks on one timeline, then the days ahead — add either from one box.",
};


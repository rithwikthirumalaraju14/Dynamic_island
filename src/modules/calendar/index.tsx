import { AnimatePresence, motion } from "motion/react";
import { Bell, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Link2, List, MapPin, Pencil, Plus, Repeat as RepeatIcon, Search, StickyNote, Trash2, Video, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/bridge";
import { parseQuickAdd } from "../../lib/quickAdd";
import { play } from "../../lib/sound";
import { cx } from "../../lib/util";
import {
  DAY,
  EVENT_COLORS,
  addEvent,
  daysOf,
  deleteEvent,
  deleteRange,
  describeEvent,
  dismissDue,
  nextUp,
  occurrencesBetween,
  saveScoped,
  snoozeDue,
  startOfDay,
  todosOn,
  updateEvent,
  useCalendar,
  useTodosForCalendar,
  monthCells,
  shiftDay,
  type CalEvent,
  type CalView,
  type Occurrence,
  type Repeat,
} from "../../state/calendar";
import { Segmented, Toggle, spring } from "../../ui/primitives";
import { useIsland } from "../../state/island";
import { useTodos } from "../../state/todos";
import { Checkbox } from "../todos/Checkbox";
import { EventDelete, EventDetails, ScopeDialog, TaskDelete, askScope, deleteEventAsk, openTask, remindText, removeEvent, showDetails } from "./actions";
import { toast } from "../../state/toast";
import { Checkbox as Tick } from "../todos/Checkbox";
import type { IslandModule } from "../types";

const fmtTime = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const toTimeInput = (t: number) => {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const REMIND_CHOICES = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
const REPEATS: { value: Repeat; label: string }[] = [
  { value: "none", label: "Once" },
  { value: "daily", label: "Daily" },
  { value: "weekdays", label: "Weekdays" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];
const UNIT: Record<string, [string, string]> = { daily: ["day", "days"], weekly: ["week", "weeks"], monthly: ["month", "months"], yearly: ["year", "years"] };
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const WEEK_LETTER = ["S", "M", "T", "W", "T", "F", "S"];
/** A day (start of day, ms) as a date input's value, and back. */
const dateValue = (day: number) => {
  const d = new Date(day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dayFrom = (value: string): number | null => (value ? startOfDay(new Date(`${value}T00:00`).getTime()) : null);
const isMeeting = (link?: string) => !!link && /teams\.microsoft|teams\.live|meet\.google|zoom\.us|webex/i.test(link);

// ---------- the form ----------

interface Draft {
  id?: string;
  title: string;
  day: number;
  /** All-day one-offs: the last day (same as `day` for a single day). */
  endDay: number;
  time: string;
  minutes: number;
  allDay: boolean;
  remind: number[];
  repeat: Repeat;
  interval: number;
  /** Weekly: which weekdays. */
  days: number[];
  ends: "never" | "on" | "after";
  until: number;
  count: number;
  link: string;
  location: string;
  notes: string;
  color: string;
}

/** A form for a new event on `day`, or for an event (shown at `at`, the occurrence you clicked). */
function draftFrom(ev: CalEvent | null, day: number, at?: { start: number; end: number }): Draft {
  if (ev) {
    const start = at?.start ?? ev.start;
    const end = at?.end ?? ev.end;
    return {
      id: ev.id,
      title: ev.title,
      day: startOfDay(start),
      endDay: startOfDay(Math.max(start, end - 1)),
      time: toTimeInput(start),
      minutes: Math.max(5, Math.round((end - start) / 60_000)),
      allDay: ev.allDay,
      remind: [...ev.remind],
      repeat: ev.repeat,
      interval: ev.interval ?? 1,
      days: ev.days?.length ? [...ev.days] : [new Date(ev.start).getDay()],
      ends: ev.until !== undefined ? "on" : ev.count !== undefined ? "after" : "never",
      until: ev.until ?? startOfDay(start) + 30 * DAY,
      count: ev.count ?? 10,
      link: ev.link ?? "",
      location: ev.location ?? "",
      notes: ev.notes ?? "",
      color: ev.color,
    };
  }
  const next = new Date();
  next.setMinutes(next.getMinutes() < 30 ? 30 : 60, 0, 0);
  return {
    title: "",
    day,
    endDay: day,
    time: toTimeInput(next.getTime()),
    minutes: 30,
    allDay: false,
    remind: [10],
    repeat: "none",
    interval: 1,
    days: [new Date(day).getDay()],
    ends: "never",
    until: day + 30 * DAY,
    count: 10,
    link: "",
    location: "",
    notes: "",
    color: EVENT_COLORS[0],
  };
}

function EventForm({ initial, onDone, occurrence }: { initial: Draft; onDone: () => void; occurrence?: Occurrence }) {
  const [d, setD] = useState<Draft>(initial);
  const patch = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const [more, setMore] = useState(!!(initial.location || initial.notes || initial.link));
  // Saving without a name: say so on the field (and shake it) instead of doing nothing.
  const [nameError, setNameError] = useState(false);
  const [shake, setShake] = useState(0);
  const nameRef = useRef<HTMLInputElement>(null);
  // Typing "Standup tomorrow 10am" fills in the date and time.
  const onTitle = (title: string) => {
    const parsed = parseQuickAdd(title);
    if (parsed.due && parsed.title && parsed.title !== title) {
      patch({ title, day: startOfDay(parsed.due), endDay: startOfDay(parsed.due), ...(parsed.hasTime ? { time: toTimeInput(parsed.due), allDay: false } : {}) });
    } else patch({ title });
    if (title.trim()) setNameError(false);
  };
  const save = async () => {
    const parsed = parseQuickAdd(d.title);
    const title = (parsed.due && parsed.title ? parsed.title : d.title).trim();
    if (!title) {
      setNameError(true);
      setShake((n) => n + 1);
      nameRef.current?.focus();
      play("error");
      return;
    }
    const [h, m] = d.time.split(":").map(Number);
    const start = d.allDay ? d.day : d.day + (h * 60 + m) * 60_000;
    // All day: from the first day to the last (a one-off can span several days).
    const lastDay = d.repeat === "none" ? Math.max(d.day, d.endDay) : d.day;
    const end = d.allDay ? lastDay + DAY : start + d.minutes * 60_000;
    const repeating = d.repeat !== "none";
    const ev: Omit<CalEvent, "id"> = {
      title,
      start,
      end,
      allDay: d.allDay,
      repeat: d.repeat,
      interval: repeating && d.repeat !== "weekdays" && d.interval > 1 ? d.interval : undefined,
      days: d.repeat === "weekly" && d.days.length ? [...d.days] : undefined,
      until: repeating && d.ends === "on" ? Math.max(d.day, d.until) : undefined,
      count: repeating && d.ends === "after" ? Math.max(1, d.count) : undefined,
      remind: [...new Set(d.remind)].sort((a, b) => a - b),
      color: d.color,
      link: d.link.trim() || undefined,
      location: d.location.trim() || undefined,
      notes: d.notes.trim() || undefined,
      skip: occurrence?.event.skip,
    };
    if (d.id && occurrence) {
      // A repeating event: this one, this and the ones after, or all of them?
      const scope = await askScope("edit", occurrence);
      if (!scope) return;
      saveScoped(occurrence, ev, scope);
    } else if (d.id) updateEvent(d.id, ev);
    else addEvent(ev);
    play("success");
    onDone();
  };
  const field = "rounded-lg bg-black/30 px-2 py-1 text-[12px] outline-none ring-1 ring-white/8 focus:ring-[var(--accent)]/50 [color-scheme:dark]";
  const unit = UNIT[d.repeat];
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={spring}
      onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onDone())}
      className="space-y-2.5 rounded-2xl bg-white/[0.06] p-3 ring-1 ring-[var(--accent)]/30"
    >
      <div>
        <motion.input
          ref={nameRef}
          key={`name-${shake}`}
          animate={shake ? { x: [0, -7, 7, -5, 5, -2, 0] } : {}}
          transition={{ duration: 0.36 }}
          autoFocus
          value={d.title}
          onChange={(e) => onTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void save()}
          placeholder="Event name — try “Standup tomorrow 10am”"
          aria-label="Event name"
          aria-invalid={nameError}
          aria-describedby={nameError ? "event-name-error" : undefined}
          className={cx(
            "w-full rounded-xl bg-black/30 px-3 py-2 text-[12.5px] outline-none ring-1 placeholder:text-ink-4",
            nameError ? "ring-bad/80 focus:ring-bad" : "ring-white/8 focus:ring-[var(--accent)]/50",
          )}
        />
        <AnimatePresence>
          {nameError && (
            <motion.div id="event-name-error" role="alert" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-1 px-1 text-[11px] text-bad">
              Give the event a name
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {/* when */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
        <CalendarDays size={12} className="text-ink-4" />
        <input
          type="date"
          value={dateValue(d.day)}
          onChange={(e) => {
            const day = dayFrom(e.target.value);
            if (day !== null) patch({ day, endDay: Math.max(day, d.endDay) });
          }}
          className={field}
          aria-label={d.allDay ? "From" : "Date"}
        />
        {d.allDay && d.repeat === "none" && (
          <>
            <span>to</span>
            <input
              type="date"
              value={dateValue(Math.max(d.day, d.endDay))}
              min={dateValue(d.day)}
              onChange={(e) => {
                const day = dayFrom(e.target.value);
                if (day !== null) patch({ endDay: Math.max(d.day, day) });
              }}
              className={field}
              aria-label="To"
            />
          </>
        )}
        {!d.allDay && <input type="time" value={d.time} onChange={(e) => e.target.value && patch({ time: e.target.value })} className={field} aria-label="Starts at" />}
        {!d.allDay && (
          <select value={d.minutes} onChange={(e) => patch({ minutes: +e.target.value })} className={field} aria-label="How long">
            {[...new Set([15, 30, 45, 60, 90, 120, 180, 240, 480, d.minutes])].sort((a, b) => a - b).map((m) => (
              <option key={m} value={m}>
                {m < 60 ? `${m} min` : `${+(m / 60).toFixed(2)} h`}
              </option>
            ))}
          </select>
        )}
        <label className="ml-auto flex items-center gap-1.5">
          All day <Toggle checked={d.allDay} onChange={(v) => patch({ allDay: v })} label="All day" />
        </label>
      </div>
      {/* repeat */}
      <div className="space-y-1.5 text-[11px] text-ink-3">
        <span className="flex items-center gap-2">
          <RepeatIcon size={12} className="text-ink-4" />
          <Segmented id="cal-repeat" value={d.repeat} onChange={(v) => patch({ repeat: v as Repeat })} options={REPEATS} />
        </span>
        {d.repeat !== "none" && (
          <div className="ml-5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {unit && (
              <span className="flex items-center gap-1.5">
                Every
                <input type="number" min={1} max={99} value={d.interval} onChange={(e) => patch({ interval: Math.max(1, Math.min(99, +e.target.value || 1)) })} className={cx(field, "w-12")} aria-label="Every how many" />
                {d.interval === 1 ? unit[0] : unit[1]}
              </span>
            )}
            {d.repeat === "weekly" && (
              <span className="flex items-center gap-0.5" role="group" aria-label="On these days">
                {WEEK.map((w) => {
                  const on = d.days.includes(w);
                  return (
                    <button
                      key={w}
                      onClick={() => patch({ days: on ? (d.days.length > 1 ? d.days.filter((x) => x !== w) : d.days) : [...d.days, w] })}
                      aria-pressed={on}
                      title={["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][w]}
                      className={cx("grid h-6 w-6 place-items-center rounded-full text-[10.5px] font-semibold transition-colors", on ? "bg-[var(--accent)] text-white" : "bg-white/[0.06] text-ink-3 hover:bg-white/12")}
                    >
                      {WEEK_LETTER[w]}
                    </button>
                  );
                })}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              Ends
              <Segmented
                id="cal-ends"
                value={d.ends}
                onChange={(v) => patch({ ends: v as Draft["ends"] })}
                options={[
                  { value: "never", label: "Never" },
                  { value: "on", label: "On date" },
                  { value: "after", label: "After" },
                ]}
              />
              {d.ends === "on" && (
                <input type="date" value={dateValue(Math.max(d.day, d.until))} min={dateValue(d.day)} onChange={(e) => { const v = dayFrom(e.target.value); if (v !== null) patch({ until: v }); }} className={field} aria-label="Repeat until" />
              )}
              {d.ends === "after" && (
                <>
                  <input type="number" min={1} max={999} value={d.count} onChange={(e) => patch({ count: Math.max(1, Math.min(999, +e.target.value || 1)) })} className={cx(field, "w-14")} aria-label="How many times" />
                  times
                </>
              )}
            </span>
          </div>
        )}
      </div>
      {/* reminders: as many as you like */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
        <Bell size={12} className="text-ink-4" />
        {d.remind.length === 0 && <span className="text-ink-4">No reminder</span>}
        {[...d.remind].sort((a, b) => a - b).map((m) => (
          <span key={m} className="flex items-center gap-1 rounded-full bg-white/[0.07] py-0.5 pr-1 pl-2 text-ink-2">
            {remindText(m, d.allDay)}
            <button onClick={() => patch({ remind: d.remind.filter((x) => x !== m) })} className="grid h-4 w-4 place-items-center rounded-full text-ink-4 hover:bg-white/10 hover:text-ink" aria-label="Remove reminder">
              <X size={10} />
            </button>
          </span>
        ))}
        <select
          value=""
          onChange={(e) => e.target.value !== "" && patch({ remind: [...d.remind, +e.target.value] })}
          className={cx(field, "py-0.5 text-[11px]")}
          aria-label="Add a reminder"
        >
          <option value="">+ Add reminder</option>
          {REMIND_CHOICES.filter((m) => !d.remind.includes(m)).map((m) => (
            <option key={m} value={m}>
              {remindText(m, d.allDay)}
            </option>
          ))}
        </select>
      </div>
      {/* place, link, notes */}
      {more ? (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <MapPin size={12} className="shrink-0 text-ink-4" />
            <input value={d.location} onChange={(e) => patch({ location: e.target.value })} placeholder="Place — optional" className={cx(field, "min-w-0 flex-1")} aria-label="Place" />
          </div>
          <div className="flex items-center gap-2">
            <Link2 size={12} className="shrink-0 text-ink-4" />
            <input value={d.link} onChange={(e) => patch({ link: e.target.value })} placeholder="Meeting link (Teams, Meet, Zoom) — optional" className={cx(field, "min-w-0 flex-1")} aria-label="Meeting link" />
          </div>
          <div className="flex items-start gap-2">
            <StickyNote size={12} className="mt-1.5 shrink-0 text-ink-4" />
            <textarea value={d.notes} onChange={(e) => patch({ notes: e.target.value })} rows={2} placeholder="Notes — optional" className={cx(field, "min-w-0 flex-1 resize-none")} aria-label="Notes" />
          </div>
        </div>
      ) : (
        <button onClick={() => setMore(true)} className="flex items-center gap-1 text-[11px] text-ink-3 hover:text-ink-2">
          <Plus size={11} /> Place, meeting link, notes
        </button>
      )}
      <div className="flex items-center gap-1.5">
        <span className="flex gap-1">
          {EVENT_COLORS.map((c) => (
            <button key={c} onClick={() => patch({ color: c })} className={cx("h-4 w-4 rounded-full ring-2 transition", d.color === c ? "ring-white/70" : "ring-transparent")} style={{ background: c }} aria-label={`Colour ${c}`} />
          ))}
        </span>
        {d.id && occurrence && (
          <button onClick={async () => (await deleteEventAsk(occurrence)) && onDone()} className="ml-2 flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-ink-3 hover:bg-bad/15 hover:text-bad">
            <Trash2 size={11} /> Delete
          </button>
        )}
        <span className="flex-1" />
        <button onClick={onDone} className="rounded-full px-3 py-1 text-[11.5px] text-ink-3 hover:bg-white/6 hover:text-ink">
          Cancel
        </button>
        <motion.button whileTap={{ y: 1 }} onClick={() => void save()} className="rounded-full bg-ink px-3 py-1 text-[11.5px] font-semibold text-black">
          {d.id ? "Save" : "Add event"}
        </motion.button>
      </div>
    </motion.div>
  );
}

// ---------- agenda ----------

function EventRow({ o, onEdit }: { o: Occurrence; onEdit: () => void }) {
  const now = Date.now();
  const live = now >= o.start && now < o.end;
  const past = now >= o.end;
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 16 }}
      transition={spring}
      onClick={() => showDetails(o)}
      title="Click for details"
      className={cx("group flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-white/[0.05]", past && "opacity-55 hover:opacity-100")}
    >
      <span className="h-8 w-[3px] shrink-0 rounded-full" style={{ background: o.event.color }} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] font-semibold">{o.event.title}</span>
          {live && <span className="rounded-full bg-good/15 px-1.5 py-[1px] text-[9.5px] font-semibold text-good">Now</span>}
        </div>
        <div className="flex items-center gap-1.5 text-[10.5px] text-ink-3">
          {o.event.allDay ? "All day" : `${fmtTime(o.start)} – ${fmtTime(o.end)}`}
          {o.event.repeat !== "none" && <RepeatIcon size={9} />}
          {o.event.remind.length > 0 && <Bell size={9} />}
          {o.event.location && (
            <span className="flex min-w-0 items-center gap-0.5 truncate">
              <MapPin size={9} className="shrink-0" /> {o.event.location}
            </span>
          )}
        </div>
      </div>
      {o.event.link && (
        <button
          onClick={(e) => (e.stopPropagation(), void api.openUrl(o.event.link!))}
          className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold text-black hover:brightness-110"
          style={{ background: o.event.color }}
          title={o.event.link}
        >
          {isMeeting(o.event.link) ? <Video size={11} /> : <Link2 size={11} />} {isMeeting(o.event.link) ? "Join" : "Open"}
        </button>
      )}
      {/* Faint until you hover, so you can always see they are there. */}
      <span className="flex opacity-40 transition-opacity group-hover:opacity-100">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          className="grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink"
          aria-label="Edit"
          title="Edit"
        >
          <Pencil size={11} />
        </button>
        <EventDelete o={o} />
      </span>
    </motion.div>
  );
}

// ---------- header ----------

const VIEWS: { value: CalView; label: React.ReactNode }[] = [
  { value: "day", label: "Day" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
  { value: "list", label: <span className="flex items-center gap-1"><List size={11} /> All</span> },
];

function periodLabel(view: CalView, day: number) {
  const d = new Date(day);
  if (view === "list") return "All events";
  if (view === "year") return String(d.getFullYear());
  if (view === "month") return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const today = startOfDay(Date.now());
  const rel = day === today ? "Today" : day === shiftDay(today, "day", 1) ? "Tomorrow" : day === shiftDay(today, "day", -1) ? "Yesterday" : null;
  const date = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
  return rel ? `${rel} · ${date}` : date;
}

function Header({ onAdd }: { onAdd: () => void }) {
  const { view, selected, set } = useCalendar();
  const today = startOfDay(Date.now());
  const onToday = view === "day" ? selected === today : view === "month" ? new Date(selected).getMonth() === new Date(today).getMonth() && new Date(selected).getFullYear() === new Date(today).getFullYear() : new Date(selected).getFullYear() === new Date(today).getFullYear();
  const step = (n: number) => set({ selected: shiftDay(selected, view, n) });
  const unit = view === "day" ? "day" : view;
  const list = view === "list";
  return (
    <div className="mb-2.5 flex items-center gap-2">
      <span className={cx("flex items-center", list && "hidden")}>
        <button onClick={() => step(-1)} className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-white/8 hover:text-ink" aria-label={`Previous ${unit}`} title={`Previous ${unit}`}>
          <ChevronLeft size={15} />
        </button>
        <button onClick={() => step(1)} className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-white/8 hover:text-ink" aria-label={`Next ${unit}`} title={`Next ${unit}`}>
          <ChevronRight size={15} />
        </button>
      </span>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={`${view}${periodLabel(view, selected)}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }} className="min-w-0 truncate text-[14px] font-semibold">
          {periodLabel(view, selected)}
        </motion.span>
      </AnimatePresence>
      {!onToday && !list && (
        <button onClick={() => set({ selected: today })} className="rounded-full bg-white/8 px-2.5 py-0.5 text-[10.5px] font-medium text-ink-2 hover:bg-white/12 hover:text-ink">
          Today
        </button>
      )}
      <span className="ml-auto flex items-center gap-2">
        <Segmented id="cal-view" value={view} onChange={(v) => set({ view: v })} options={VIEWS} />
        <button onClick={onAdd} className="flex h-7 items-center gap-1 rounded-full bg-ink px-2.5 text-[11px] font-semibold text-black hover:bg-white">
          <Plus size={12} /> Event
        </button>
      </span>
    </div>
  );
}

/** Colours of the events on each day in [from, to), keyed by start of day. */
function useBusy(from: number, to: number) {
  const events = useCalendar((s) => s.events);
  return useMemo(() => {
    const busy = new Map<number, Occurrence[]>();
    occurrencesBetween(events, from, to).forEach((o) => {
      for (const d of daysOf(o)) if (d >= startOfDay(from) && d < to) busy.set(d, [...(busy.get(d) ?? []), o]);
    });
    return busy;
  }, [events, from, to]);
}

// ---------- month view ----------

function MonthView() {
  const { selected, set } = useCalendar();
  const todos = useTodosForCalendar();
  const cells = monthCells(selected);
  const busy = useBusy(cells[0], cells[41] + DAY);
  const today = startOfDay(Date.now());
  const month = new Date(selected).getMonth();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-7 pb-1 text-center text-[9.5px] font-semibold tracking-wide text-ink-4 uppercase">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6 gap-[3px]">
        {cells.map((d) => {
          const inMonth = new Date(d).getMonth() === month;
          const occ = busy.get(d) ?? [];
          const tasks = todosOn(todos, d).filter((t) => !t.done).length;
          const isToday = d === today;
          return (
            <button
              key={d}
              onClick={() => set({ selected: d, view: "day" })}
              title="Open this day"
              className={cx(
                "flex min-h-0 flex-col items-stretch overflow-hidden rounded-lg px-1 py-0.5 text-left transition-colors",
                d === selected ? "bg-white/[0.09] ring-1 ring-[var(--accent)]/50" : inMonth ? "bg-white/[0.03] hover:bg-white/[0.07]" : "hover:bg-white/[0.04]",
              )}
            >
              <span className="flex items-center justify-between">
                <span className={cx("grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10.5px]", isToday ? "bg-ink font-semibold text-black" : inMonth ? "text-ink-2" : "text-ink-4")}>{new Date(d).getDate()}</span>
                {tasks > 0 && <span className="text-[8.5px] text-ink-4">✓{tasks}</span>}
              </span>
              {occ.slice(0, 2).map((o) => (
                <span key={o.key} className="mt-[2px] truncate rounded-[4px] px-1 text-[9px] leading-[13px] font-medium" style={{ background: `color-mix(in oklab, ${o.event.color} 22%, transparent)`, color: o.event.color }}>
                  {o.event.title}
                </span>
              ))}
              {occ.length > 2 && <span className="px-1 text-[8.5px] leading-[11px] text-ink-4">+{occ.length - 2} more</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- year view ----------

function YearView() {
  const { selected, set } = useCalendar();
  const year = new Date(selected).getFullYear();
  const from = new Date(year, 0, 1).getTime();
  const busy = useBusy(from, new Date(year + 1, 0, 1).getTime());
  const today = startOfDay(Date.now());
  return (
    <div className="grid min-h-0 flex-1 grid-cols-6 content-start gap-x-2 gap-y-3">
      {Array.from({ length: 12 }, (_, m) => {
        const first = new Date(year, m, 1).getTime();
        const cells = monthCells(first);
        const count = cells.reduce((n, d) => n + (new Date(d).getMonth() === m ? (busy.get(d)?.length ?? 0) : 0), 0);
        const current = new Date(today).getFullYear() === year && new Date(today).getMonth() === m;
        return (
          <div key={m} className={cx("rounded-xl px-1 py-1 transition-colors hover:bg-white/[0.04]", current && "bg-white/[0.03]")}>
            <button onClick={() => set({ selected: first, view: "month" })} className="flex w-full items-baseline justify-between px-0.5 pb-0.5 text-left">
              <span className={cx("text-[11px] font-semibold", current ? "text-[var(--accent-ink)]" : "text-ink-2")}>{new Date(first).toLocaleDateString(undefined, { month: "short" })}</span>
              {count > 0 && <span className="text-[9px] text-ink-4">{count}</span>}
            </button>
            <div className="grid grid-cols-7">
              {cells.map((d) => {
                const inMonth = new Date(d).getMonth() === m;
                if (!inMonth) return <span key={d} className="h-[14px]" />;
                const occ = busy.get(d);
                return (
                  <button
                    key={d}
                    onClick={() => set({ selected: d, view: "day" })}
                    className={cx("grid h-[14px] place-items-center rounded-full text-[8.5px] tabular-nums", d === today ? "bg-ink font-semibold text-black" : occ ? "font-semibold" : "text-ink-3 hover:text-ink")}
                    style={d !== today && occ ? { color: occ[0].event.color, background: `color-mix(in oklab, ${occ[0].event.color} 18%, transparent)` } : undefined}
                  >
                    {new Date(d).getDate()}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------- day view ----------

function WeekStrip() {
  const { selected, set } = useCalendar();
  const monday = shiftDay(selected, "day", -((new Date(selected).getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(monday, "day", i));
  const busy = useBusy(days[0], days[6] + DAY);
  const todos = useTodosForCalendar();
  const today = startOfDay(Date.now());
  return (
    <div className="mb-2 grid grid-cols-7 gap-1">
      {days.map((d) => {
        const occ = busy.get(d) ?? [];
        const tasks = todosOn(todos, d).some((t) => !t.done);
        const sel = d === selected;
        return (
          <button key={d} onClick={() => set({ selected: d })} className={cx("relative flex flex-col items-center rounded-xl py-1 transition-colors", sel ? "bg-ink text-black" : "hover:bg-white/[0.06]")}>
            <span className={cx("text-[9px] font-semibold tracking-wide uppercase", sel ? "text-black/60" : "text-ink-4")}>{new Date(d).toLocaleDateString(undefined, { weekday: "short" })}</span>
            <span className={cx("text-[13px] font-semibold tabular-nums", !sel && (d === today ? "text-[var(--accent-ink)]" : "text-ink-2"))}>{new Date(d).getDate()}</span>
            <span className="flex h-[4px] gap-[2px]">
              {occ.slice(0, 3).map((o) => (
                <span key={o.key} className="h-[4px] w-[4px] rounded-full" style={{ background: sel ? "rgba(0,0,0,.55)" : o.event.color }} />
              ))}
              {tasks && occ.length < 3 && <span className={cx("h-[4px] w-[4px] rounded-full", sel ? "bg-black/35" : "bg-white/35")} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function DayView({ form, setForm, editing, setEditing }: { form: Draft | null; setForm: (d: Draft | null) => void; editing: Occurrence | null; setEditing: (o: Occurrence | null) => void }) {
  const { events, selected } = useCalendar();
  const toggle = useTodos((s) => s.toggle);
  const todos = useTodosForCalendar();
  const day = occurrencesBetween(events, selected, selected + DAY);
  const dayTodos = todosOn(todos, selected);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WeekStrip />
      <div className="scroll min-h-0 flex-1 space-y-1 pr-1">
        <AnimatePresence initial={false}>{form && <EventForm key={form.id ?? "new"} initial={form} occurrence={editing ?? undefined} onDone={() => (setForm(null), setEditing(null))} />}</AnimatePresence>
        <AnimatePresence initial={false}>
          {day.map((o) => (
            <EventRow
              key={o.key}
              o={o}
              onEdit={() => {
                setEditing(o);
                setForm(draftFrom(o.event, startOfDay(o.start), o));
              }}
            />
          ))}
        </AnimatePresence>
        {dayTodos.length > 0 && (
          <div className="pt-1">
            <div className="px-1 pb-1 text-[11px] font-semibold text-ink-3">Tasks due</div>
            {dayTodos.map((t) => (
              <div key={t.id} onClick={() => openTask(t.id)} title="Click to edit" className="group flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1 text-[11.5px] hover:bg-white/[0.05]">
                <span onClick={(e) => e.stopPropagation()} className="grid place-items-center">
                  <Checkbox
                    size={14}
                    checked={t.done}
                    onChange={() => {
                      if (!t.done) play("success");
                      toggle(t.id);
                    }}
                  />
                </span>
                <span className={cx("min-w-0 flex-1 truncate", t.done ? "text-ink-4 line-through" : "text-ink-2")}>{t.title}</span>
                {t.hasTime && t.due && <span className="shrink-0 text-[10px] text-ink-4">{fmtTime(t.due)}</span>}
                <TaskDelete id={t.id} className="opacity-40 group-hover:opacity-100" />
              </div>
            ))}
          </div>
        )}
        {!day.length && !dayTodos.length && !form && (
          <button onClick={() => setForm(draftFrom(null, selected))} className="flex w-full flex-col items-center gap-1.5 rounded-2xl border border-dashed border-white/10 py-7 text-[11.5px] text-ink-3 transition-colors hover:border-white/20 hover:text-ink-2">
            <CalendarDays size={18} className="text-ink-4" />
            Nothing planned · add an event with a reminder
          </button>
        )}
      </div>
    </div>
  );
}

function CalendarView() {
  const view = useCalendar((s) => s.view);
  const [form, setForm] = useState<Draft | null>(null);
  const [editing, setEditing] = useState<Occurrence | null>(null);
  // Opened from Agenda ("edit:<event>@<start>"): that day, with the event's form open.
  const route = useIsland((s) => s.route);
  const nonce = useIsland((s) => s.routeNonce);
  useEffect(() => {
    if (!route?.startsWith("edit:")) return;
    const [id, at] = route.slice(5).split("@");
    const s = useCalendar.getState();
    const ev = s.events.find((e) => e.id === id);
    if (!ev) return;
    const start = Number(at) || ev.start;
    const o = { key: `${ev.id}@${start}`, event: ev, start, end: start + (ev.end - ev.start) };
    s.set({ view: "day", selected: startOfDay(start) });
    setEditing(o);
    setForm(draftFrom(ev, startOfDay(start), o));
  }, [route, nonce]);
  const editOccurrence = (o: Occurrence) => {
    useCalendar.getState().set({ view: "day", selected: startOfDay(o.start) });
    setEditing(o);
    setForm(draftFrom(o.event, startOfDay(o.start), o));
  };
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);
  const add = () => {
    const s = useCalendar.getState();
    s.set({ view: "day" });
    setEditing(null);
    setForm(draftFrom(null, s.selected));
  };
  return (
    <div className="relative flex h-full flex-col">
      <EventDetails onEdit={editOccurrence} />
      <ScopeDialog />
      <Header onAdd={add} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.985 }} transition={{ duration: 0.14 }} className="flex min-h-0 flex-1 flex-col">
          {view === "day" ? (
            <DayView form={form} setForm={setForm} editing={editing} setEditing={setEditing} />
          ) : view === "month" ? (
            <MonthView />
          ) : view === "year" ? (
            <YearView />
          ) : (
            <ListView onEdit={editOccurrence} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// ---------- all events ----------

/**
 * Every event once (a repeating one is one row, not hundreds): find it, edit it, delete it, tick
 * several and delete them together, or clear everything in a date range.
 */
function ListView({ onEdit }: { onEdit: (o: Occurrence) => void }) {
  const [mode, setMode] = useState<"upcoming" | "all">("upcoming");
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <Segmented
        id="cal-list-mode"
        value={mode}
        onChange={setMode}
        options={[
          { value: "upcoming", label: "Upcoming" },
          { value: "all", label: "All events" },
        ]}
      />
      {mode === "upcoming" ? <Schedule /> : <AllEvents onEdit={onEdit} />}
    </div>
  );
}

/** The schedule: everything coming up, day by day, for as far ahead as you scroll. */
function Schedule() {
  const events = useCalendar((s) => s.events);
  const todos = useTodosForCalendar();
  const toggle = useTodos((s) => s.toggle);
  const [days, setDays] = useState(60);
  const today = startOfDay(Date.now());
  const to = today + days * DAY;
  const groups = useMemo(() => {
    const m = new Map<number, ({ kind: "event"; o: Occurrence } | { kind: "task"; t: (typeof todos)[number] })[]>();
    const add = (d: number, x: { kind: "event"; o: Occurrence } | { kind: "task"; t: (typeof todos)[number] }) => m.set(d, [...(m.get(d) ?? []), x]);
    occurrencesBetween(events, today, to).forEach((o) => add(Math.max(today, startOfDay(o.start)), { kind: "event", o }));
    todos.filter((t) => !t.done && t.due !== undefined && t.due < to).forEach((t) => add(Math.max(today, startOfDay(t.due!)), { kind: "task", t }));
    return [...m.entries()].sort((x, y) => x[0] - y[0]);
  }, [events, todos, today, to]);
  const label = (d: number) => {
    const date = new Date(d).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
    return d === today ? `Today · ${date}` : d === today + DAY ? `Tomorrow · ${date}` : date;
  };
  return (
    <div className="scroll min-h-0 flex-1 space-y-3 pr-1">
      {groups.map(([d, list]) => (
        <div key={d}>
          <div className={cx("sticky top-0 z-10 bg-[#0c0c10]/95 px-1 py-1 text-[11px] font-semibold backdrop-blur", d === today ? "text-[var(--accent-ink)]" : "text-ink-3")}>{label(d)}</div>
          <div className="space-y-0.5">
            {list.map((x) =>
              x.kind === "event" ? (
                <div key={x.o.key} onClick={() => showDetails(x.o)} title="Click for details" className="group flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-white/[0.05]">
                  <span className="w-[58px] shrink-0 text-[10.5px] text-ink-3 tabular-nums">{x.o.event.allDay ? "All day" : fmtTime(x.o.start)}</span>
                  <span className="h-6 w-[3px] shrink-0 rounded-full" style={{ background: x.o.event.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-medium text-ink">{x.o.event.title}</span>
                    {(x.o.event.location || x.o.event.repeat !== "none") && (
                      <span className="flex items-center gap-1 truncate text-[10px] text-ink-4">
                        {x.o.event.repeat !== "none" && <RepeatIcon size={9} />}
                        {x.o.event.location}
                      </span>
                    )}
                  </span>
                  <EventDelete o={x.o} className="opacity-40 group-hover:opacity-100" />
                </div>
              ) : (
                <div key={x.t.id} onClick={() => openTask(x.t.id)} title="Click to edit" className="group flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-white/[0.05]">
                  <span className="w-[58px] shrink-0 text-[10.5px] text-ink-3 tabular-nums">{x.t.hasTime ? fmtTime(x.t.due!) : x.t.due! < today ? "Overdue" : "Task"}</span>
                  <span onClick={(e) => e.stopPropagation()} className="grid w-[3px] place-items-center">
                    <Checkbox
                      size={14}
                      checked={false}
                      onChange={() => {
                        play("success");
                        toggle(x.t.id);
                      }}
                    />
                  </span>
                  <span className="ml-2 min-w-0 flex-1 truncate text-[12px] text-ink-2">{x.t.title}</span>
                  <TaskDelete id={x.t.id} className="opacity-40 group-hover:opacity-100" />
                </div>
              ),
            )}
          </div>
        </div>
      ))}
      {!groups.length && <div className="rounded-2xl border border-dashed border-white/10 py-8 text-center text-[11.5px] text-ink-3">Nothing coming up in the next {days} days</div>}
      <button onClick={() => setDays(days + 60)} className="mx-auto block rounded-full bg-white/[0.06] px-3 py-1 text-[11px] text-ink-2 hover:bg-white/10">
        Show the next 60 days
      </button>
    </div>
  );
}

/**
 * Every event once (a repeating one is one row, not hundreds): find it, edit it, delete it, tick
 * several and delete them together, or clear everything in a date range.
 */
function AllEvents({ onEdit }: { onEdit: (o: Occurrence) => void }) {
  const events = useCalendar((s) => s.events);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [range, setRange] = useState<{ from: number; to: number } | null>(null);
  const today = startOfDay(Date.now());
  const lastDay = (e: CalEvent) => (e.repeat === "none" ? startOfDay(Math.max(e.start, e.end - 1)) : (e.until ?? Infinity));
  const shown = events
    .filter((e) => !q.trim() || e.title.toLowerCase().includes(q.trim().toLowerCase()) || (e.location ?? "").toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(lastDay(a) < today) - Number(lastDay(b) < today) || a.start - b.start);
  // The occurrence a row stands for: the next one still to come, or the first.
  const nextOf = (e: CalEvent): Occurrence => occurrencesBetween([e], today, today + 400 * DAY)[0] ?? { key: `${e.id}@${e.start}`, event: e, start: e.start, end: e.end };
  const groups: { title: string; list: CalEvent[] }[] = [
    { title: "Repeating", list: shown.filter((e) => e.repeat !== "none" && lastDay(e) >= today) },
    { title: "Coming up", list: shown.filter((e) => e.repeat === "none" && lastDay(e) >= today) },
    { title: "Past", list: shown.filter((e) => lastDay(e) < today) },
  ].filter((g) => g.list.length);
  const deletePicked = () => {
    const undos = picked.map((id) => deleteEvent(id));
    const n = picked.length;
    setPicked([]);
    play("tick");
    toast(`Deleted ${n} event${n > 1 ? "s" : ""}`, { label: "Undo", run: () => undos.forEach((u) => u()) });
  };
  const inRange = range ? occurrencesBetween(events, range.from, range.to + DAY).filter((o) => o.start >= range.from && o.start < range.to + DAY).length : 0;
  const field = "rounded-lg bg-black/30 px-2 py-0.5 text-[11px] outline-none ring-1 ring-white/8 focus:ring-[var(--accent)]/50 [color-scheme:dark]";
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <label className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-full bg-white/[0.05] px-2.5 ring-1 ring-white/[0.06] focus-within:ring-[var(--accent)]/50">
          <Search size={12} className="text-ink-4" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${events.length} event${events.length === 1 ? "" : "s"}`} className="min-w-0 flex-1 bg-transparent text-[11.5px] outline-none placeholder:text-ink-4" />
        </label>
        <button onClick={() => setRange(range ? null : { from: today, to: today + 6 * DAY })} className={cx("flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium", range ? "bg-white/12 text-ink" : "bg-white/[0.05] text-ink-2 hover:bg-white/10")}>
          <CalendarRange size={12} /> Delete a date range
        </button>
      </div>
      <AnimatePresence initial={false}>
        {range && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-bad/[0.08] p-2 text-[11px] text-ink-2 ring-1 ring-bad/25">
              From
              <input type="date" value={dateValue(range.from)} onChange={(e) => { const d = dayFrom(e.target.value); if (d !== null) setRange({ from: d, to: Math.max(d, range.to) }); }} className={field} aria-label="Delete from" />
              to
              <input type="date" value={dateValue(range.to)} min={dateValue(range.from)} onChange={(e) => { const d = dayFrom(e.target.value); if (d !== null) setRange({ ...range, to: Math.max(range.from, d) }); }} className={field} aria-label="Delete to" />
              <span className="text-ink-3">{inRange ? `${inRange} on those days` : "Nothing on those days"}</span>
              <button
                disabled={!inRange}
                onClick={() => {
                  const r = deleteRange(range.from, range.to);
                  setRange(null);
                  play("tick");
                  toast(`Deleted ${r.count} from those days`, { label: "Undo", run: r.undo });
                }}
                className="ml-auto rounded-full bg-bad px-3 py-0.5 text-[11px] font-semibold text-white disabled:opacity-35"
              >
                Delete them
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {picked.length > 0 && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2 rounded-xl bg-white/[0.06] px-2.5 py-1.5 text-[11.5px]">
            <span className="font-semibold">{picked.length} selected</span>
            <button onClick={() => setPicked(shown.map((e) => e.id))} className="text-ink-3 hover:text-ink">Select all</button>
            <button onClick={() => setPicked([])} className="text-ink-3 hover:text-ink">Clear</button>
            <button onClick={deletePicked} className="ml-auto flex items-center gap-1 rounded-full bg-bad px-3 py-0.5 text-[11px] font-semibold text-white">
              <Trash2 size={11} /> Delete {picked.length}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="scroll min-h-0 flex-1 space-y-2 pr-1">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="px-1 pb-1 text-[10.5px] font-semibold tracking-wide text-ink-4 uppercase">{g.title}</div>
            <div className="space-y-0.5">
              {g.list.map((e) => {
                const on = picked.includes(e.id);
                return (
                  <div key={e.id} onClick={() => showDetails(nextOf(e))} title="Click for details" className={cx("group flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors", on ? "bg-white/[0.08]" : "hover:bg-white/[0.05]", g.title === "Past" && "opacity-60 hover:opacity-100")}>
                    <span onClick={(ev) => ev.stopPropagation()} className="grid place-items-center">
                      <Tick size={14} checked={on} onChange={() => setPicked(on ? picked.filter((x) => x !== e.id) : [...picked, e.id])} />
                    </span>
                    <span className="h-7 w-[3px] shrink-0 rounded-full" style={{ background: e.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-medium text-ink">{e.title}</span>
                      <span className="flex items-center gap-1 truncate text-[10.5px] text-ink-3">
                        {e.repeat !== "none" && <RepeatIcon size={9} className="shrink-0" />}
                        {describeEvent(e)}
                      </span>
                    </span>
                    <span className="flex opacity-40 transition-opacity group-hover:opacity-100">
                      <button onClick={(ev) => (ev.stopPropagation(), onEdit(nextOf(e)))} className="grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink" aria-label="Edit" title="Edit">
                        <Pencil size={11} />
                      </button>
                      <button
                        onClick={(ev) => {
                          ev.stopPropagation();
                          removeEvent({ key: `${e.id}@${e.start}`, event: e, start: e.start, end: e.end }, "all");
                        }}
                        className="grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-bad"
                        aria-label={e.repeat !== "none" ? "Delete every one" : "Delete"}
                        title={e.repeat !== "none" ? "Delete it (every repeat)" : "Delete"}
                      >
                        <Trash2 size={11} />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {!groups.length && <div className="rounded-2xl border border-dashed border-white/10 py-8 text-center text-[11.5px] text-ink-3">{q ? `Nothing matches “${q}”` : "No events yet · add one with + Event"}</div>}
      </div>
    </div>
  );
}

// ---------- the pill ----------

function useCalendarActivity() {
  const { events, due, hiddenCountdowns } = useCalendar();
  const [, tick] = useState(0);
  const soon = nextUp(events);
  const counting = soon && !hiddenCountdowns.includes(soon.key) && !due;
  useEffect(() => {
    if (!due && !counting) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [due, counting]);

  const join = (ev: CalEvent) =>
    ev.link ? (
      <motion.button
        whileTap={{ y: 1 }}
        onClick={(e) => {
          e.stopPropagation();
          void api.openUrl(ev.link!);
          dismissDue();
        }}
        className="flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-black hover:brightness-110"
        style={{ background: ev.color }}
      >
        {isMeeting(ev.link) ? <Video size={11} /> : <Link2 size={11} />} {isMeeting(ev.link) ? "Join" : "Open"}
      </motion.button>
    ) : null;
  const inText = (start: number) => {
    const m = Math.round((start - Date.now()) / 60_000);
    return m <= 0 ? "now" : m < 60 ? `in ${m} min` : `at ${fmtTime(start)}`;
  };

  // A task's reminder (like a reminders app): Later or Done.
  if (due?.taskId) {
    const t = useTodos.getState().todos.find((x) => x.id === due.taskId);
    if (t) {
      return {
        priority: 87,
        width: 400,
        opens: "todos",
        left: (
          <motion.span initial={{ y: -4, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="grid h-7 w-7 place-items-center rounded-full bg-[var(--accent)]/25 text-[var(--accent-ink)]">
            <Bell size={14} />
          </motion.span>
        ),
        center: (
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-[11.5px] font-semibold text-ink">{t.title}</span>
            <span className="truncate text-[10.5px] text-ink-3">Reminder · {fmtTime(due.start)}</span>
          </span>
        ),
        right: (
          <span className="flex items-center gap-1">
            <motion.button whileTap={{ y: 1 }} onClick={(e) => (e.stopPropagation(), snoozeDue(10))} className="h-6 rounded-full bg-white/10 px-2.5 text-[11px] font-semibold text-ink-2 hover:bg-white/16" title="Remind me in 10 minutes">
              10 min
            </motion.button>
            <motion.button whileTap={{ y: 1 }} onClick={(e) => (e.stopPropagation(), snoozeDue(60))} className="h-6 rounded-full bg-white/10 px-2.5 text-[11px] font-semibold text-ink-2 hover:bg-white/16" title="Remind me in an hour">
              1 hr
            </motion.button>
            <motion.button
              whileTap={{ y: 1 }}
              onClick={(e) => {
                e.stopPropagation();
                useTodos.getState().toggle(t.id);
                dismissDue();
                play("success");
              }}
              className="h-6 rounded-full bg-ink px-2.5 text-[11px] font-semibold text-black hover:bg-white"
            >
              Done
            </motion.button>
          </span>
        ),
      };
    }
  }
  // A reminder that's due: it stays until you act on it.
  if (due) {
    const ev = events.find((e) => e.id === due.eventId);
    if (ev) {
      return {
        priority: 87,
        width: ev.link ? 430 : 390,
        opens: "calendar",
        left: (
          <motion.span initial={{ y: -4, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="grid h-7 w-7 place-items-center rounded-full" style={{ background: `color-mix(in oklab, ${ev.color} 24%, transparent)`, color: ev.color }}>
            <Bell size={14} />
          </motion.span>
        ),
        center: (
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-[11.5px] font-semibold text-ink">{ev.title}</span>
            <span className="truncate text-[10.5px] text-ink-3">{ev.allDay ? "Today" : `Starts ${inText(due.start)} · ${fmtTime(due.start)}`}</span>
          </span>
        ),
        right: (
          <span className="flex items-center gap-1">
            <motion.button
              whileTap={{ y: 1 }}
              onClick={(e) => {
                e.stopPropagation();
                snoozeDue(5);
              }}
              className="h-6 rounded-full bg-white/10 px-2.5 text-[11px] font-semibold text-ink-2 hover:bg-white/16"
            >
              Later
            </motion.button>
            {join(ev) ?? (
              <motion.button
                whileTap={{ y: 1 }}
                onClick={(e) => {
                  e.stopPropagation();
                  dismissDue();
                  play("success");
                }}
                className="h-6 rounded-full px-2.5 text-[11px] font-semibold text-black"
                style={{ background: ev.color }}
              >
                OK
              </motion.button>
            )}
          </span>
        ),
      };
    }
  }
  // The next event within 15 minutes: a quiet countdown.
  if (counting && soon) {
    return {
      priority: 58,
      width: soon.event.link ? 380 : 320,
      opens: "calendar",
      left: <CalendarDays size={15} style={{ color: soon.event.color }} />,
      center: (
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-[11.5px] font-semibold text-ink">{soon.event.title}</span>
          <span className="truncate text-[10.5px] text-ink-3">{Date.now() >= soon.start ? "Happening now" : `Starts ${inText(soon.start)}`}</span>
        </span>
      ),
      right: (
        <span className="flex items-center gap-1">
          {join(soon.event)}
          <button
            onClick={(e) => {
              e.stopPropagation();
              useCalendar.getState().set({ hiddenCountdowns: [...useCalendar.getState().hiddenCountdowns, soon.key] });
            }}
            className="grid h-6 w-6 place-items-center rounded-full text-ink-4 hover:bg-white/10 hover:text-ink"
            aria-label="Hide"
          >
            <X size={11} />
          </button>
        </span>
      ),
    };
  }
  return null;
}

export const calendarModule: IslandModule = {
  id: "calendar",
  title: "Calendar",
  icon: CalendarDays,
  size: { w: 640, h: 400 },
  View: CalendarView,
  useActivity: useCalendarActivity,
  description: "Your events with reminders, repeating events, meeting links with a Join button, and to-dos on their due day.",
};

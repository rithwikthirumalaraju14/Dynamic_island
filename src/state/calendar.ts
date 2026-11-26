/**
 * Calendar: your events (one-off or repeating), reminders before them, and a countdown to the
 * next one in the pill. To-dos with a due date show up on their day too.
 *
 * Reminders are checked every 15 s. Each one fires once per occurrence (remembered for two days,
 * so restarting the app doesn't repeat them); "Later" snoozes it.
 */
import { create } from "zustand";
import { persist } from "../lib/persist";
import { useTodos, type Todo } from "./todos";

export type CalView = "day" | "month" | "year" | "list";
export type Repeat = "none" | "daily" | "weekdays" | "weekly" | "monthly" | "yearly";
/** Which occurrences a change to a repeating event applies to (as in Google / Apple Calendar). */
export type Scope = "this" | "following" | "all";

export interface CalEvent {
  id: string;
  title: string;
  /** Start / end of the first occurrence (ms). All-day events span whole days. */
  start: number;
  end: number;
  allDay: boolean;
  repeat: Repeat;
  /** Minutes before the start to remind you (0 = when it starts). */
  remind: number[];
  color: string;
  /** A meeting link (Teams, Meet, Zoom…): the reminder gets a Join button. */
  link?: string;
  notes?: string;
  /** Occurrences you deleted from a repeating event (their start times). */
  skip?: number[];
  /** A repeating event stops after this day (start of day, ms). None: it goes on. */
  until?: number;
  /** …or after this many times. */
  count?: number;
  /** Every N days / weeks / months / years (1 = every one). */
  interval?: number;
  /** Weekly: on these weekdays (0 = Sunday). None: the weekday it started on. */
  days?: number[];
  location?: string;
  /** One occurrence of a repeating event that you changed on its own: which series, and which day it was. */
  seriesId?: string;
  origStart?: number;
}

/** One occurrence of an event on the calendar. */
export interface Occurrence {
  key: string;
  event: CalEvent;
  start: number;
  end: number;
}

/** A reminder asking for attention right now: an event's, or a task's (`taskId`). */
export interface DueReminder {
  key: string;
  eventId: string;
  start: number;
  minutes: number;
  taskId?: string;
}

interface CalendarState {
  events: CalEvent[];
  /** Reminder keys already shown (key → when), so each fires once. */
  fired: Record<string, number>;
  /** Snoozed reminders: key → when to show again. */
  snoozed: Record<string, number>;
  due: DueReminder | null;
  /** The day shown in the agenda (start of day, ms); the month/year views show the period around it. */
  selected: number;
  view: CalView;
  /** Next-event countdowns you closed (occurrence key). */
  hiddenCountdowns: string[];
  set: (p: Partial<CalendarState>) => void;
}

export const DAY = 86_400_000;
export const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

export const EVENT_COLORS = ["#7c6cff", "#4fb4ff", "#3fe0b0", "#ffc94a", "#ff8fab", "#ff7a59"];

export const useCalendar = create<CalendarState>((set) => ({
  events: [],
  fired: {},
  snoozed: {},
  due: null,
  selected: startOfDay(Date.now()),
  view: "day",
  hiddenCountdowns: [],
  set: (p) => set(p),
}));

// ---------- occurrences ----------

/** Does a repeating event fall on `day` (a start of day)? */
function repeatsOn(ev: CalEvent, day: number): boolean {
  const first = startOfDay(ev.start);
  if (day < first) return false;
  const n = Math.max(1, ev.interval ?? 1);
  const d = new Date(day);
  const f = new Date(first);
  switch (ev.repeat) {
    case "daily":
      return Math.round((day - first) / DAY) % n === 0;
    case "weekdays":
      return d.getDay() >= 1 && d.getDay() <= 5;
    case "weekly": {
      const on = ev.days?.length ? ev.days : [f.getDay()];
      if (!on.includes(d.getDay())) return false;
      // Weeks counted from the Sunday of the first one.
      const week = (t: number) => startOfDay(t) - new Date(t).getDay() * DAY;
      return Math.round((week(day) - week(first)) / (7 * DAY)) % n === 0;
    }
    case "monthly": {
      const months = (d.getFullYear() - f.getFullYear()) * 12 + d.getMonth() - f.getMonth();
      return d.getDate() === f.getDate() && months % n === 0;
    }
    case "yearly":
      return d.getMonth() === f.getMonth() && d.getDate() === f.getDate() && (d.getFullYear() - f.getFullYear()) % n === 0;
    default:
      return false;
  }
}

/** Every occurrence of `ev` overlapping [from, to). Repeats are expanded (capped). */
export function occurrences(ev: CalEvent, from: number, to: number): Occurrence[] {
  const len = Math.max(0, ev.end - ev.start);
  const out: Occurrence[] = [];
  const push = (s: number) => {
    if (s < to && s + Math.max(len, 1) > from && !ev.skip?.includes(s)) out.push({ key: `${ev.id}@${s}`, event: ev, start: s, end: s + len });
  };
  if (ev.repeat === "none") {
    push(ev.start);
    return out;
  }
  const first = new Date(ev.start);
  const at = (day: number) => {
    const s = new Date(day);
    s.setHours(first.getHours(), first.getMinutes(), 0, 0);
    return s.getTime();
  };
  const last = ev.until !== undefined ? ev.until + DAY : Infinity;
  // "After N times" counts from the very first one; otherwise start just before the range.
  const counting = ev.count !== undefined;
  const lookBack = Math.ceil(len / DAY) + 1;
  let day = counting ? startOfDay(ev.start) : Math.max(startOfDay(ev.start), startOfDay(from) - lookBack * DAY);
  let seen = 0;
  for (let i = 0; day < to && day < last && i < (counting ? 20000 : 800); day += DAY, i++) {
    if (!repeatsOn(ev, day)) continue;
    const s = at(day);
    if (s < ev.start) continue;
    if (counting && seen >= ev.count!) break;
    seen++;
    push(s);
  }
  return out;
}

/** The days an occurrence covers (an all-day event can span several), as starts of days. */
export function daysOf(o: { start: number; end: number }): number[] {
  const out: number[] = [];
  const last = Math.max(o.start, o.end - 1);
  for (let d = startOfDay(o.start), n = 0; d <= last && n < 366; d += DAY, n++) out.push(d);
  return out;
}

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Every day", "Every 2 weeks on Mon, Wed", "Every year on 5 Nov"… */
export function repeatText(ev: Pick<CalEvent, "repeat" | "interval" | "days" | "start">): string {
  const n = Math.max(1, ev.interval ?? 1);
  const every = (one: string, many: string) => (n === 1 ? `Every ${one}` : `Every ${n} ${many}`);
  const f = new Date(ev.start);
  switch (ev.repeat) {
    case "daily":
      return every("day", "days");
    case "weekdays":
      return "Every weekday";
    case "weekly": {
      const on = (ev.days?.length ? [...ev.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) : [f.getDay()]).map((d) => WEEKDAY[d]).join(", ");
      return `${every("week", "weeks")} on ${on}`;
    }
    case "monthly":
      return `${every("month", "months")} on the ${f.getDate()}`;
    case "yearly":
      return `${every("year", "years")} on ${f.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
    default:
      return "Once";
  }
}

/** "Every day from 5 Nov until 20 Nov · all day", "Tue 5 Nov, 10:00–10:30"… for the list of events. */
export function describeEvent(ev: CalEvent): string {
  const date = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", ...(new Date(t).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
  const time = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const when = ev.allDay ? "all day" : `${time(ev.start)}–${time(ev.end)}`;
  if (ev.repeat === "none") {
    const lastDay = startOfDay(Math.max(ev.start, ev.end - 1));
    if (ev.allDay && lastDay > startOfDay(ev.start)) return `${date(ev.start)} – ${date(lastDay)} · all day`;
    return `${new Date(ev.start).toLocaleDateString(undefined, { weekday: "short" })} ${date(ev.start)} · ${when}`;
  }
  return `${repeatText(ev)} from ${date(ev.start)}${ev.until !== undefined ? ` until ${date(ev.until)}` : ""}${ev.count ? `, ${ev.count} times` : ""} · ${when}`;
}

/**
 * Deletes everything on the days from `from` to `to` (both starts of days, inclusive): one-off
 * events inside the range go, repeating ones skip those days. Returns how many occurrences went,
 * and a function that puts it all back.
 */
export function deleteRange(from: number, to: number): { count: number; undo: () => void } {
  const before = useCalendar.getState().events;
  const end = to + DAY;
  const hit = occurrencesBetween(before, from, end).filter((o) => o.start >= from && o.start < end);
  if (!hit.length) return { count: 0, undo: () => {} };
  const byEvent = new Map<string, number[]>();
  hit.forEach((o) => byEvent.set(o.event.id, [...(byEvent.get(o.event.id) ?? []), o.start]));
  useCalendar.setState((s) => ({
    events: s.events.flatMap((e) => {
      const starts = byEvent.get(e.id);
      if (!starts) return [e];
      if (e.repeat === "none") return [];
      return [{ ...e, skip: [...(e.skip ?? []), ...starts] }];
    }),
    due: s.due && byEvent.has(s.due.eventId) ? null : s.due,
  }));
  return { count: hit.length, undo: () => useCalendar.setState({ events: before }) };
}

export function occurrencesBetween(events: CalEvent[], from: number, to: number) {
  return events.flatMap((e) => occurrences(e, from, to)).sort((a, b) => a.start - b.start || Number(b.event.allDay) - Number(a.event.allDay));
}

/** To-dos due on a given day (shown read-only in the agenda). */
export function todosOn(todos: Todo[], day: number) {
  return todos.filter((t) => t.due !== undefined && startOfDay(t.due) === day);
}

// ---------- editing ----------

export function addEvent(e: Omit<CalEvent, "id">) {
  const ev = { ...e, id: crypto.randomUUID() };
  useCalendar.setState((s) => ({ events: [...s.events, ev] }));
  return ev.id;
}
export function updateEvent(id: string, patch: Partial<CalEvent>) {
  useCalendar.setState((s) => ({ events: s.events.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
}
/** Puts the whole calendar back as it was (for Undo). */
function snapshot(): () => void {
  const before = useCalendar.getState().events;
  return () => useCalendar.setState({ events: before });
}

/** How many occurrences of `ev` come before `start` (for "after N times" when a series is split). */
function indexOf(ev: CalEvent, start: number) {
  return occurrences({ ...ev, skip: [] }, ev.start, start).filter((o) => o.start < start).length;
}

/**
 * Deletes one occurrence (`this`), it and everything after (`following`), or the whole event
 * (`all`). Returns Undo.
 */
export function deleteScoped(o: Occurrence, scope: Scope): () => void {
  const undo = snapshot();
  const ev = o.event;
  // A one-off (even one changed on its own out of a series) is just itself.
  if (ev.repeat === "none") {
    useCalendar.setState((s) => ({ events: s.events.filter((e) => e.id !== ev.id), due: s.due?.eventId === ev.id ? null : s.due }));
    return undo;
  }
  const whole = scope === "all" || (scope === "following" && o.start <= ev.start);
  // The whole family: the original series, the parts it was split into, and the days you
  // changed on their own. "All" takes all of it; "following" the ones from this day on.
  const root = ev.seriesId ?? ev.id;
  const family = (e: CalEvent) => e.id === root || e.seriesId === root;
  const ownedBy = (e: CalEvent) => e.id !== ev.id && family(e) && (scope === "all" || (e.origStart ?? e.start) >= o.start);
  if (whole) {
    useCalendar.setState((s) => ({ events: s.events.filter((e) => e.id !== ev.id && !ownedBy(e)), due: s.due && s.events.some((e) => e.id === s.due!.eventId && (e.id === ev.id || ownedBy(e))) ? null : s.due }));
  } else if (scope === "this") {
    updateEvent(ev.id, { skip: [...(ev.skip ?? []), o.start] });
  } else {
    // Ends the day before this one.
    useCalendar.setState((s) => ({
      events: s.events
        .filter((e) => !ownedBy(e))
        .map((e) => (e.id === ev.id ? { ...e, until: startOfDay(o.start) - DAY, count: ev.count !== undefined ? indexOf(ev, o.start) : undefined } : e)),
    }));
  }
  return undo;
}

/**
 * Saves a change to one occurrence: just this one (it becomes its own event), this and the ones
 * after (the series is split there), or every one (the series moves by the same amount).
 */
export function saveScoped(o: Occurrence, next: Omit<CalEvent, "id">, scope: Scope) {
  const ev = o.event;
  if (ev.repeat === "none") return updateEvent(ev.id, next);
  if (scope === "this") {
    updateEvent(ev.id, { skip: [...(ev.skip ?? []), o.start] });
    addEvent({ ...next, repeat: "none", until: undefined, count: undefined, interval: undefined, days: undefined, skip: undefined, seriesId: ev.seriesId ?? ev.id, origStart: o.start });
    return;
  }
  if (scope === "following" && o.start > ev.start) {
    const before = indexOf(ev, o.start);
    updateEvent(ev.id, { until: startOfDay(o.start) - DAY, count: ev.count !== undefined ? before : undefined });
    addEvent({ ...next, skip: (ev.skip ?? []).filter((t) => t > o.start), count: next.count !== undefined && ev.count !== undefined ? Math.max(1, next.count - before) : next.count, seriesId: ev.seriesId ?? ev.id, origStart: o.start });
    return;
  }
  // Every one: keep the series' first date, moved by however much this one moved.
  const shift = next.start - o.start;
  updateEvent(ev.id, { ...next, start: ev.start + shift, end: ev.start + shift + (next.end - next.start), skip: (ev.skip ?? []).map((t) => t + shift) });
}

/** A copy of an event, starting at this occurrence (one-off). */
export function duplicateEvent(o: Occurrence) {
  const { id: _id, skip: _s, seriesId: _sid, origStart: _o, ...rest } = o.event;
  return addEvent({ ...rest, title: `${o.event.title} (copy)`, start: o.start, end: o.end, repeat: "none", until: undefined, count: undefined, interval: undefined, days: undefined });
}

/**
 * Deletes an event (the whole series, for a repeating one), or just one occurrence of a
 * repeating event. Returns a function that puts it back (for Undo).
 */
export function deleteEvent(id: string, occurrenceStart?: number): () => void {
  const before = useCalendar.getState().events.find((e) => e.id === id);
  useCalendar.setState((s) => {
    const ev = s.events.find((e) => e.id === id);
    if (ev && occurrenceStart !== undefined && ev.repeat !== "none") {
      return { events: s.events.map((e) => (e.id === id ? { ...e, skip: [...(e.skip ?? []), occurrenceStart] } : e)) };
    }
    return { events: s.events.filter((e) => e.id !== id), due: s.due?.eventId === id ? null : s.due };
  });
  return () => {
    if (!before) return;
    useCalendar.setState((s) => ({ events: s.events.some((e) => e.id === id) ? s.events.map((e) => (e.id === id ? before : e)) : [...s.events, before] }));
  };
}

// ---------- reminders ----------

export function dismissDue() {
  useCalendar.setState({ due: null });
}
export function snoozeDue(minutes = 5) {
  // (Works for event and task reminders alike: the key says which.)
  const { due, snoozed } = useCalendar.getState();
  if (!due) return;
  useCalendar.setState({ due: null, snoozed: { ...snoozed, [due.key]: Date.now() + minutes * 60_000 } });
}

/** The next timed occurrence starting within `withinMin` minutes (for the pill countdown). */
export function nextUp(events: CalEvent[], now = Date.now(), withinMin = 15) {
  return occurrencesBetween(events, now - 60_000, now + withinMin * 60_000).find((o) => !o.event.allDay && o.start >= now - 60_000) ?? null;
}

/** Checks reminders every 15 s; `onDue` plays the sound and wakes the pet. */
export function startCalendarLoop(onDue: (r: DueReminder, ev: CalEvent) => void, onTaskDue?: (t: Todo) => void) {
  let today = startOfDay(Date.now());
  const tick = () => {
    const s = useCalendar.getState();
    const now = Date.now();
    // Past midnight: if you were looking at "today", keep looking at today.
    if (startOfDay(now) !== today) {
      if (s.selected === today) s.set({ selected: startOfDay(now) });
      today = startOfDay(now);
    }
    // Snoozed ones come back first.
    for (const [key, at] of Object.entries(s.snoozed)) {
      if (now < at || s.due) continue;
      const { [key]: _, ...rest } = s.snoozed;
      if (key.startsWith("task|")) {
        const [, taskId, dueStr] = key.split("|");
        const t = useTodos.getState().todos.find((x) => x.id === taskId && !x.done);
        useCalendar.setState({ snoozed: rest, ...(t ? { due: { key, eventId: "", taskId, start: +dueStr, minutes: 0 } } : {}) });
        if (t) onTaskDue?.(t);
        return;
      }
      const [eventId, startStr, minStr] = key.split("|");
      const ev = s.events.find((e) => e.id === eventId);
      useCalendar.setState({ snoozed: rest, ...(ev ? { due: { key, eventId, start: +startStr, minutes: +minStr } } : {}) });
      if (ev) onDue({ key, eventId, start: +startStr, minutes: +minStr }, ev);
      return;
    }
    if (s.due) return;
    // Tasks with a time: an alert when they're due (once), like a reminders app.
    const todo = useTodos.getState();
    for (const t of todo.todos) {
      if (t.done || !t.hasTime || t.due === undefined || t.remindedAt || now < t.due || now - t.due > 2 * 3_600_000) continue;
      todo.update(t.id, { remindedAt: now });
      const due = { key: `task|${t.id}|${t.due}`, eventId: "", taskId: t.id, start: t.due, minutes: 0 };
      useCalendar.setState({ due });
      onTaskDue?.(t);
      return;
    }
    for (const o of occurrencesBetween(s.events, now - 5 * 60_000, now + 25 * 60 * 60_000)) {
      for (const m of o.event.remind) {
        const fireAt = o.event.allDay ? o.start + 9 * 3_600_000 - m * 60_000 : o.start - m * 60_000; // all-day: 9:00
        const key = `${o.event.id}|${o.start}|${m}`;
        // Fire once, from its time until 5 minutes after the event started (not for long-past ones).
        if (now >= fireAt && now < o.start + 5 * 60_000 + (o.event.allDay ? DAY : 0) && !s.fired[key]) {
          const fired = Object.fromEntries(Object.entries({ ...s.fired, [key]: now }).filter(([, at]) => now - at < 2 * DAY));
          const due = { key, eventId: o.event.id, start: o.start, minutes: m };
          useCalendar.setState({ fired, due });
          onDue(due, o.event);
          return;
        }
      }
    }
  };
  tick();
  const id = setInterval(tick, 15_000);
  return () => clearInterval(id);
}

export const hydrateCalendar = () =>
  persist(useCalendar, {
    key: "calendar",
    version: 1,
    pick: (s) => ({ events: s.events, fired: s.fired, snoozed: s.snoozed }),
    apply: (d) => d,
  });

// So the agenda re-renders when to-dos change, without importing the whole todos module elsewhere.
export const useTodosForCalendar = () => useTodos((s) => s.todos);

/** Moves `day` by n days, months or years (months clamp: 31 Jan + 1 month = 28/29 Feb). */
export function shiftDay(day: number, unit: CalView, n: number) {
  const d = new Date(day);
  if (unit === "day") d.setDate(d.getDate() + n);
  else {
    const want = d.getDate();
    d.setDate(1);
    if (unit === "month") d.setMonth(d.getMonth() + n);
    else d.setFullYear(d.getFullYear() + n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(want, last));
  }
  return startOfDay(d.getTime());
}

/** The 42 days (6 weeks, Monday first) shown for the month containing `day`. */
export function monthCells(day: number) {
  const first = new Date(day);
  first.setDate(1);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i).getTime());
}

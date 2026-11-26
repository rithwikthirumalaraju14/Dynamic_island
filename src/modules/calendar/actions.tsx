/**
 * What you can do with a task or an event wherever it shows up in Plan (Agenda, Calendar,
 * Tasks), the way calendar apps do it:
 *  - click an event and you get its details first (when, repeats, reminders, place, notes, Join),
 *    with Edit, Duplicate and Delete;
 *  - changing or deleting a repeating event asks "This event / This and following / All events";
 *  - every delete can be undone.
 */
import { AnimatePresence, motion } from "motion/react";
import { Bell, CalendarDays, Copy, Link2, MapPin, Pencil, Repeat as RepeatIcon, StickyNote, Trash2, Video, X } from "lucide-react";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { api } from "../../lib/bridge";
import { play } from "../../lib/sound";
import { cx } from "../../lib/util";
import { DAY, deleteScoped, duplicateEvent, repeatText, startOfDay, type Occurrence, type Scope } from "../../state/calendar";
import { useIsland } from "../../state/island";
import { toast } from "../../state/toast";
import { useTodos } from "../../state/todos";
import { spring } from "../../ui/primitives";

const day = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const time = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const isMeeting = (link?: string) => !!link && /teams\.microsoft|teams\.live|meet\.google|zoom\.us|webex/i.test(link);

/** "10 minutes before", "1 day before", "At the start"… */
export function remindText(m: number, allDay: boolean) {
  if (allDay) return m === 0 ? "On the day, 9:00" : m % 1440 === 0 ? `${m / 1440} day${m / 1440 > 1 ? "s" : ""} before, 9:00` : `${m} min before 9:00`;
  if (m === 0) return "At the start";
  if (m % 10080 === 0) return `${m / 10080} week${m / 10080 > 1 ? "s" : ""} before`;
  if (m % 1440 === 0) return `${m / 1440} day${m / 1440 > 1 ? "s" : ""} before`;
  if (m % 60 === 0) return `${m / 60} hour${m / 60 > 1 ? "s" : ""} before`;
  return `${m} minutes before`;
}

/** The "when" line: "Thu 5 Nov · 10:00 – 10:30", "5 – 8 Nov · all day". */
export function whenText(o: { start: number; end: number; event: { allDay: boolean } }) {
  if (o.event.allDay) {
    const last = startOfDay(Math.max(o.start, o.end - 1));
    return last > startOfDay(o.start) ? `${day(o.start)} – ${day(last)} · all day` : `${day(o.start)} · all day`;
  }
  return `${day(o.start)} · ${time(o.start)} – ${time(o.end)}`;
}

// ───────────────────────── "this event / following / all" ─────────────────────────

interface Ask {
  kind: "delete" | "edit";
  o: Occurrence;
  resolve: (s: Scope | null) => void;
}
const useAsk = create<{ ask: Ask | null }>(() => ({ ask: null }));

/** Asks which occurrences a change to a repeating event is for. Null: cancelled. */
export function askScope(kind: "delete" | "edit", o: Occurrence): Promise<Scope | null> {
  if (o.event.repeat === "none") return Promise.resolve("all");
  return new Promise((resolve) => useAsk.setState({ ask: { kind, o, resolve } }));
}

/** The question itself (rendered once in each Plan view). */
export function ScopeDialog() {
  const ask = useAsk((s) => s.ask);
  const [pick, setPick] = useState<Scope>("this");
  useEffect(() => setPick("this"), [ask]);
  const done = (s: Scope | null) => {
    ask?.resolve(s);
    useAsk.setState({ ask: null });
  };
  const options: { v: Scope; label: string }[] = [
    { v: "this", label: "This event" },
    { v: "following", label: "This and following events" },
    { v: "all", label: "All events" },
  ];
  return (
    <AnimatePresence>
      {ask && (
        <motion.div key="scope" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-50 grid place-items-center bg-black/55 backdrop-blur-[2px]" onClick={() => done(null)}>
          <motion.div
            initial={{ scale: 0.94, y: 8 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={spring}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), done(null))}
            role="dialog"
            aria-label={ask.kind === "delete" ? "Delete repeating event" : "Change repeating event"}
            className="w-[300px] rounded-2xl bg-[#16161d] p-4 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/10"
          >
            <div className="text-[13.5px] font-semibold">{ask.kind === "delete" ? "Delete repeating event" : "Change repeating event"}</div>
            <div className="mt-0.5 truncate text-[11px] text-ink-3">
              “{ask.o.event.title}” · {day(ask.o.start)}
            </div>
            <div className="mt-3 space-y-1">
              {options.map((op) => (
                <label key={op.v} className={cx("flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-[12.5px] transition-colors", pick === op.v ? "bg-white/[0.08] text-ink" : "text-ink-2 hover:bg-white/[0.04]")}>
                  <input type="radio" name="scope" checked={pick === op.v} onChange={() => setPick(op.v)} className="accent-[var(--accent)]" autoFocus={op.v === "this"} />
                  {op.label}
                </label>
              ))}
            </div>
            <div className="mt-3 flex justify-end gap-1.5">
              <button onClick={() => done(null)} className="rounded-full px-3 py-1 text-[12px] text-ink-3 hover:bg-white/6 hover:text-ink">
                Cancel
              </button>
              <button onClick={() => done(pick)} className={cx("rounded-full px-3.5 py-1 text-[12px] font-semibold", ask.kind === "delete" ? "bg-bad text-white" : "bg-ink text-black")}>
                {ask.kind === "delete" ? "Delete" : "OK"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ───────────────────────── deleting ─────────────────────────

/** Delete (asking first for a repeating event); offers Undo. Resolves true if it was deleted. */
export async function deleteEventAsk(o: Occurrence): Promise<boolean> {
  const scope = await askScope("delete", o);
  if (!scope) return false;
  removeEvent(o, scope);
  return true;
}

export function removeEvent(o: Occurrence, scope: Scope) {
  const undo = deleteScoped(o, scope);
  play("tick");
  const name = o.event.title.slice(0, 28);
  const text =
    o.event.repeat === "none" || scope === "all"
      ? o.event.repeat === "none"
        ? `Deleted “${name}”`
        : `Deleted every “${name}”`
      : scope === "this"
        ? `Deleted “${name}” on ${day(o.start)}`
        : `Deleted “${name}” from ${day(o.start)} on`;
  toast(text, { label: "Undo", run: undo });
}

/** Delete a task; offers Undo. */
export function removeTask(id: string) {
  const s = useTodos.getState();
  const t = s.remove(id);
  if (!t) return;
  play("tick");
  toast(`Deleted “${t.title.slice(0, 28)}”`, { label: "Undo", run: () => useTodos.getState().restore(t) });
}

const btn = "grid h-6 w-6 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-white/10 hover:text-bad";

/** The delete button for an event (a repeating one asks which). */
export function EventDelete({ o, className }: { o: Occurrence; className?: string }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        void deleteEventAsk(o);
      }}
      className={cx(btn, className)}
      aria-label="Delete event"
      title="Delete"
    >
      <Trash2 size={12} />
    </button>
  );
}

/** The delete button for a task. */
export function TaskDelete({ id, className }: { id: string; className?: string }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        removeTask(id);
      }}
      className={cx(btn, className)}
      aria-label="Delete task"
      title="Delete"
    >
      <Trash2 size={12} />
    </button>
  );
}

// ───────────────────────── opening things ─────────────────────────

/** Open an event straight into its edit form (Calendar, on its day). */
export function openEvent(o: Occurrence) {
  useIsland.getState().expand("calendar", `edit:${o.event.id}@${o.start}`, true);
}

/** Open a task (Tasks, expanded so you can edit it). */
export function openTask(id: string) {
  useIsland.getState().expand("todos", `task:${id}`, true);
}

// ───────────────────────── the details card ─────────────────────────

const useDetails = create<{ o: Occurrence | null }>(() => ({ o: null }));
/** Show an event's details (the card every calendar app opens on a click). */
export const showDetails = (o: Occurrence) => useDetails.setState({ o });
export const closeDetails = () => useDetails.setState({ o: null });

/** The card (rendered once in each Plan view). `onEdit` opens the form. */
export function EventDetails({ onEdit }: { onEdit: (o: Occurrence) => void }) {
  const o = useDetails((s) => s.o);
  useEffect(() => {
    if (!o) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      closeDetails();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [o]);
  const ev = o?.event;
  return (
    <AnimatePresence>
      {o && ev && (
        <motion.div key="details" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-40 grid place-items-center bg-black/45" onClick={closeDetails}>
          <motion.div
            initial={{ scale: 0.95, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.97, opacity: 0 }}
            transition={spring}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={`Event: ${ev.title}`}
            className="w-[380px] max-w-[92%] rounded-2xl bg-[#16161d] p-4 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/10"
          >
            <div className="flex items-start gap-3">
              <span className="mt-1 h-3.5 w-3.5 shrink-0 rounded-[5px]" style={{ background: ev.color }} />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] leading-snug font-semibold break-words">{ev.title}</div>
                <div className="mt-0.5 text-[12px] text-ink-2">{whenText(o)}</div>
              </div>
              <span className="flex shrink-0 items-center">
                <button onClick={() => (closeDetails(), onEdit(o))} className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink" title="Edit" aria-label="Edit">
                  <Pencil size={13} />
                </button>
                <button
                  onClick={() => {
                    const id = duplicateEvent(o);
                    closeDetails();
                    play("tick");
                    toast("Duplicated · it's a copy you can change", { label: "Edit it", run: () => useIsland.getState().expand("calendar", `edit:${id}@${o.start}`, true) });
                  }}
                  className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink"
                  title="Duplicate"
                  aria-label="Duplicate"
                >
                  <Copy size={13} />
                </button>
                <button onClick={async () => (await deleteEventAsk(o)) && closeDetails()} className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-bad" title="Delete" aria-label="Delete">
                  <Trash2 size={13} />
                </button>
                <button onClick={closeDetails} className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink" title="Close (Esc)" aria-label="Close">
                  <X size={14} />
                </button>
              </span>
            </div>
            <div className="mt-3 space-y-2 pl-[26px] text-[12px] text-ink-2">
              {ev.repeat !== "none" && (
                <Line icon={<RepeatIcon size={13} />}>
                  {repeatText(ev)}
                  {ev.until !== undefined ? `, until ${day(ev.until)}` : ev.count ? `, ${ev.count} times` : ""}
                </Line>
              )}
              <Line icon={<Bell size={13} />}>{ev.remind.length ? ev.remind.map((m) => remindText(m, ev.allDay)).join(" · ") : <span className="text-ink-4">No reminder</span>}</Line>
              {ev.location && (
                <Line icon={<MapPin size={13} />}>
                  <button onClick={() => void api.openUrl(`https://www.google.com/maps/search/${encodeURIComponent(ev.location!)}`)} className="text-left hover:underline" title="Open in Maps">
                    {ev.location}
                  </button>
                </Line>
              )}
              {ev.notes && (
                <Line icon={<StickyNote size={13} />}>
                  <span className="whitespace-pre-wrap">{ev.notes}</span>
                </Line>
              )}
              {o.start < Date.now() && o.end < Date.now() && (
                <Line icon={<CalendarDays size={13} />}>
                  <span className="text-ink-4">This one is over · {Math.max(1, Math.round((Date.now() - o.end) / DAY))} day{Math.round((Date.now() - o.end) / DAY) > 1 ? "s" : ""} ago</span>
                </Line>
              )}
            </div>
            {ev.link && (
              <button onClick={() => void api.openUrl(ev.link!)} className="mt-3 ml-[26px] flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold text-black hover:brightness-110" style={{ background: ev.color }}>
                {isMeeting(ev.link) ? <Video size={13} /> : <Link2 size={13} />} {isMeeting(ev.link) ? "Join meeting" : "Open link"}
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Line({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-[1px] -ml-[26px] w-4 shrink-0 text-ink-4">{icon}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}

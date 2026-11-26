/**
 * Phone ⇄ PC: while the Phone tool is open, your phone can open a link on the same Wi-Fi (the QR
 * code) to download the files you chose and send photos or files back to this PC. The link works
 * only on your network and stops by itself after 15 minutes without use.
 */
import { motion } from "motion/react";
import { Smartphone } from "lucide-react";
import { create } from "zustand";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { api, isTauri, on, type WorkshopProbe } from "../lib/bridge";
import { play } from "../lib/sound";
import { showActivity, useActivities } from "./activities";
import { react } from "./pet";
import { useSettings } from "./settings";
import { useStash } from "./stash";

export interface PhoneLog {
  kind: "download" | "received" | "text";
  name: string;
  path: string | null;
  at: number;
}

interface PhoneState {
  files: WorkshopProbe[];
  link: { url: string; qr: string } | null;
  status: "off" | "waiting" | "connected";
  error: string | null;
  log: PhoneLog[];
  /** A phone asking to connect, waiting for your answer. */
  asking: { ip: string; device: string } | null;
  /** The transfer under way, for the live progress on the notch and in the Phone tool. */
  transfer: { dir: "down" | "up"; name: string; done: number; total: number } | null;
  /** Text sent to the phone (newest first): the phone shows it with a Copy button. */
  texts: string[];
}

export const usePhone = create<PhoneState>(() => ({ files: [], link: null, status: "off", error: null, log: [], asking: null, transfer: null, texts: [] }));

/** Send text to the phone over the encrypted link (it shows up there within a couple of seconds). */
export function sendTextToPhone(text: string) {
  const t = text.trim();
  if (!t) return;
  const texts = [t, ...usePhone.getState().texts.filter((x) => x !== t)].slice(0, 20);
  usePhone.setState({ texts });
  void api.phoneTexts(texts);
}

export function removePhoneText(i: number) {
  const texts = usePhone.getState().texts.filter((_, j) => j !== i);
  usePhone.setState({ texts });
  void api.phoneTexts(texts);
}

const pct = (t: { done: number; total: number }) => (t.total ? Math.min(100, Math.round((t.done / t.total) * 100)) : 0);

/** The live line for a transfer: name, a bar and the percentage (on the notch and in the Phone tool). */
export function TransferLine({ compact = false }: { compact?: boolean }) {
  const t = usePhone((s) => s.transfer);
  if (!t) return null;
  const p = pct(t);
  return (
    <span className={`flex min-w-0 flex-1 flex-col ${compact ? "gap-1" : "gap-1.5"}`}>
      <span className="flex min-w-0 items-baseline gap-1.5 text-[11.5px]">
        <span className="shrink-0 font-semibold text-ink">{t.dir === "down" ? "To your phone" : "From your phone"}</span>
        <span className="truncate text-ink-3">{t.name}</span>
      </span>
      <span className="h-1 overflow-hidden rounded-full bg-white/10">
        <motion.span className="block h-full rounded-full bg-[#3fe0b0]" initial={false} animate={{ width: `${p}%` }} transition={{ type: "tween", duration: 0.25 }} />
      </span>
    </span>
  );
}

function TransferPct() {
  const t = usePhone((s) => s.transfer);
  return <span className="tabular text-[11px] font-semibold text-[#3fe0b0]">{t ? (pct(t) >= 100 ? "Done" : `${pct(t)}%`) : ""}</span>;
}

let shownFor = "";
/** Keeps the live transfer card on the notch while bytes are moving. */
function showTransfer(t: { dir: string; name: string; done: number; total: number }) {
  const key = t.dir + t.name;
  const done = t.total > 0 && t.done >= t.total;
  // Re-show only when a new file starts, near the end of its time, or when it finishes.
  const live = useActivities.getState().transients.find((x) => x.id === "phone-transfer");
  if (key === shownFor && live && live.expiresAt - Date.now() > 8000 && !done) return;
  shownFor = done ? "" : key;
  showActivity({
    id: "phone-transfer",
    priority: 91,
    ttl: done ? 2200 : 20_000,
    width: 360,
    opens: "workshop",
    left: (
      <span className="grid h-6 w-6 place-items-center rounded-lg bg-[#3fe0b0]/20 text-[#3fe0b0]">
        <Smartphone size={13} />
      </span>
    ),
    center: <TransferLine compact />,
    right: <TransferPct />,
  });
}

/** A short line on the notch about the phone. */
function note(text: string, ok = true) {
  showActivity({
    id: "phone-note",
    priority: 86,
    ttl: 3200,
    width: 320,
    opens: "workshop",
    left: (
      <span className={`grid h-6 w-6 place-items-center rounded-lg ${ok ? "bg-[#3fe0b0]/20 text-[#3fe0b0]" : "bg-white/10 text-ink-2"}`}>
        <Smartphone size={13} />
      </span>
    ),
    center: <span className="truncate text-[11.5px] text-ink-2">{text}</span>,
  });
}

/** Your answer to "Allow this phone?". */
export function answerPhone(allow: boolean) {
  const a = usePhone.getState().asking;
  if (!a) return;
  void api.phoneAllow(a.ip, allow);
  usePhone.setState({ asking: null, status: allow ? "connected" : usePhone.getState().status });
  useActivities.getState().dismiss("phone-ask");
}

/** Share these files (or none: then it's just for receiving). Keeps the same link if it's on. */
export async function sharePhone(files: WorkshopProbe[]) {
  usePhone.setState({ files, error: null });
  try {
    const link = await api.phoneShare(files.map((f) => f.path));
    if (!link) return usePhone.setState({ link: null, status: "off", error: "Works in the app, on your Wi-Fi" });
    usePhone.setState((s) => ({ link, status: s.status === "connected" ? "connected" : "waiting" }));
    // A new link starts a new session: hand it the text you'd sent, too.
    const texts = usePhone.getState().texts;
    if (texts.length) void api.phoneTexts(texts);
  } catch (e) {
    usePhone.setState({ link: null, status: "off", error: String(e) });
  }
}

export function stopPhone() {
  void api.phoneStop();
  usePhone.setState({ link: null, status: "off", asking: null });
}

export function startPhoneFeeds() {
  let clear: ReturnType<typeof setTimeout> | undefined;
  const offProgress = on("phone://progress", (t) => {
    clearTimeout(clear);
    usePhone.setState({ transfer: t, status: "connected" });
    showTransfer(t);
    // Finished (or stalled): the card goes after a moment.
    clear = setTimeout(() => usePhone.setState({ transfer: null }), t.total && t.done >= t.total ? 1200 : 15_000);
  });
  const offEvents = on("phone://event", (e) => {
    if (e.kind === "stopped") return usePhone.setState({ link: null, status: "off", asking: null, transfer: null });
    if (e.kind === "left") {
      usePhone.setState({ status: "waiting", transfer: null });
      useActivities.getState().dismiss("phone-transfer");
      return note("Your phone disconnected", false);
    }
    if (e.kind === "cancelled") {
      usePhone.setState({ transfer: null });
      useActivities.getState().dismiss("phone-transfer");
      return note(`${e.name} wasn't finished on the phone`, false);
    }
    if (e.kind === "download") note(`Sent to your phone · ${e.name}`);
    if (e.kind === "text") {
      // Text from the phone: straight onto the clipboard (Ctrl+V anywhere).
      if (isTauri) void writeText(e.name);
      else void navigator.clipboard?.writeText(e.name).catch(() => {});
      play("pop");
      usePhone.setState((s) => ({ status: "connected", log: [{ kind: "text" as const, name: e.name, path: null, at: Date.now() }, ...s.log].slice(0, 30) }));
      return note(`Text from your phone, copied · ${e.name.replace(/\s+/g, " ").slice(0, 40)}`);
    }
    if (e.kind === "ask" && e.ip) {
      // A phone opened the link: you decide whether it may connect.
      usePhone.setState({ asking: { ip: e.ip, device: e.device ?? "A phone" } });
      play("chime");
      if (useSettings.getState().petEnabled) react("curious", 2400);
      showActivity({
        id: "phone-ask",
        priority: 97,
        ttl: 60_000,
        width: 380,
        opens: "workshop",
        left: (
          <span className="grid h-6 w-6 place-items-center rounded-lg bg-[var(--accent)]/25 text-[var(--accent-ink)]">
            <Smartphone size={13} />
          </span>
        ),
        center: <span className="truncate text-[11.5px] text-ink-2"><b className="font-semibold text-ink">{e.device ?? "A phone"}</b> wants to connect</span>,
        right: (
          <span className="flex gap-1">
            <button className="rounded-full bg-ink px-2.5 py-0.5 text-[10.5px] font-semibold text-black hover:bg-white" onClick={(ev) => (ev.stopPropagation(), answerPhone(true))}>
              Allow
            </button>
            <button className="rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[10.5px] font-semibold text-ink-2 hover:bg-white/14" onClick={(ev) => (ev.stopPropagation(), answerPhone(false))}>
              Deny
            </button>
          </span>
        ),
      });
      return;
    }
    if (e.kind === "visit") return usePhone.setState({ status: "connected" });
    usePhone.setState((s) => ({ status: "connected", log: [{ kind: e.kind as PhoneLog["kind"], name: e.name, path: e.path, at: Date.now() }, ...s.log].slice(0, 30) }));
    if (e.kind !== "received" || !e.path) return;
    // Something arrived from the phone: keep it in Library and say so on the pill.
    void useStash.getState().addFiles([e.path]);
    play("pop");
    if (useSettings.getState().petEnabled) react("excited", 1800);
    const path = e.path;
    showActivity({
      id: "phone-received",
      priority: 88,
      ttl: 6000,
      width: 360,
      opens: "workshop",
      left: (
        <motion.span initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="grid h-6 w-6 place-items-center rounded-lg bg-[#3fe0b0]/20 text-[#3fe0b0]">
          <Smartphone size={13} />
        </motion.span>
      ),
      center: <span className="truncate text-[11.5px] text-ink-2">From your phone · <b className="font-semibold text-ink">{e.name}</b></span>,
      right: (
        <span className="flex gap-1">
          <button className="rounded-full bg-white/10 px-2 py-0.5 text-[10.5px] font-semibold text-ink hover:bg-white/16" onClick={(ev) => (ev.stopPropagation(), void api.openPath(path))}>
            Open
          </button>
          <button className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10.5px] font-semibold text-ink-2 hover:bg-white/12" onClick={(ev) => (ev.stopPropagation(), void api.revealPath(path))}>
            Show
          </button>
        </span>
      ),
    });
  });
  return () => {
    offProgress();
    offEvents();
    clearTimeout(clear);
  };
}

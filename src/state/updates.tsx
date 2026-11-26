/**
 * Updates. A check shortly after start and every 12 hours; if there's a newer version it is
 * downloaded in the background (unless switched off in Settings) and the island offers
 * "Restart to update". The update is only installed if it's signed with the author's key,
 * which the app carries the public half of, so nobody else can push one.
 */
import { getVersion } from "@tauri-apps/api/app";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { RefreshCw } from "lucide-react";
import NOTES from "../releaseNotes.json";
import { create } from "zustand";
import { isTauri } from "../lib/bridge";
import { persist } from "../lib/persist";
import { showActivity } from "./activities";
import { compareVersions } from "./entitlements";
import { useIsland } from "./island";
import { useSettings } from "./settings";

export type UpdateStatus = "idle" | "checking" | "uptodate" | "available" | "downloading" | "ready" | "error";

interface UpdateState {
  status: UpdateStatus;
  version: string | null;
  notes: string | null;
  /** 0–1 while downloading. */
  progress: number;
  error: string | null;
  checkedAt: number;
  /** The newest version we've told the user about, and when: an update ignored for a few days installs at the next launch. */
  seenVersion: string | null;
  seenAt: number;
  /** The version that ran last time: a newer one now means we've just been updated. */
  lastRunVersion: string | null;
  /** Just updated to this and the notes haven't been opened yet (the header offers "What's new"). */
  whatsNew: string | null;
  /** The sheet over the open island: the waiting update, or what's new in a version. */
  sheet: { kind: "update" } | { kind: "notes"; version: string } | null;
}

export const useUpdates = create<UpdateState>(() => ({ status: "idle", version: null, notes: null, progress: 0, error: null, checkedAt: 0, seenVersion: null, seenAt: 0, lastRunVersion: null, whatsNew: null, sheet: null }));

export const hydrateUpdates = () =>
  persist(useUpdates, { key: "updates", version: 1, pick: (s) => ({ seenVersion: s.seenVersion, seenAt: s.seenAt, lastRunVersion: s.lastRunVersion, whatsNew: s.whatsNew }), apply: (d) => d });

/** How long an update can sit unclicked before the next launch installs it. */
const GRACE_MS = 3 * 86_400_000;

export interface ReleaseNotes {
  version: string;
  date?: string;
  title?: string;
  items: string[];
}

/** The notes for a version: the ones this app carries, else the update's own text (one line per point). */
export function notesFor(version: string, body?: string | null): ReleaseNotes | null {
  const known = (NOTES as ReleaseNotes[]).find((n) => n.version === version);
  if (known) return known;
  const items = (body ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean);
  return items.length ? { version, items } : null;
}

/** Opens the island on the update sheet ("Restart to update" plus what's in it). */
export function openUpdateSheet() {
  const i = useIsland.getState();
  if (i.mode !== "expanded") i.expand(undefined, null, true);
  i.set({ settingsOpen: false, helpOpen: false });
  useUpdates.setState({ sheet: { kind: "update" } });
}

/** Opens the island on what's new in `version` (this one by default). */
export async function openWhatsNew(version?: string) {
  const v = version ?? useUpdates.getState().whatsNew ?? (await getVersion().catch(() => null));
  if (!v) return;
  const i = useIsland.getState();
  if (i.mode !== "expanded") i.expand(undefined, null, true);
  i.set({ settingsOpen: false, helpOpen: false });
  useUpdates.setState({ sheet: { kind: "notes", version: v }, whatsNew: null });
}

export const closeUpdateSheet = () => useUpdates.setState({ sheet: null });

let pending: Update | null = null;
let busy = false;

async function download() {
  if (!pending || busy) return;
  busy = true;
  let total = 0;
  let got = 0;
  useUpdates.setState({ status: "downloading", progress: 0, error: null });
  try {
    await pending.download((e) => {
      if (e.event === "Started") total = e.data.contentLength ?? 0;
      if (e.event === "Progress") {
        got += e.data.chunkLength;
        if (total) useUpdates.setState({ progress: Math.min(1, got / total) });
      }
    });
    useUpdates.setState({ status: "ready", progress: 1 });
    // Say so on the pill; after that the open island's header keeps a "Restart to update" button.
    announceReady();
  } catch (e) {
    useUpdates.setState({ status: "error", error: String(e) });
  } finally {
    busy = false;
  }
}

/** Asks the update address whether there's a newer version. `manual`: the user pressed the button. */
export async function checkForUpdates(manual = false, atStartup = false) {
  if (!isTauri || busy || useUpdates.getState().status === "ready") return;
  useUpdates.setState({ status: "checking", error: null });
  try {
    const u = await check();
    useUpdates.setState({ checkedAt: Date.now() });
    if (!u) {
      useUpdates.setState({ status: "uptodate" });
      return;
    }
    pending = u;
    useUpdates.setState({ status: "available", version: u.version, notes: u.body ?? null });
    if (useUpdates.getState().seenVersion !== u.version) useUpdates.setState({ seenVersion: u.version, seenAt: Date.now() });
    const auto = useSettings.getState().autoUpdate;
    if (manual || auto) await download();
    // Ignored for a few days and the app has just started (say after the PC was restarted): install now.
    if (atStartup && auto && !manual && useUpdates.getState().status === "ready" && Date.now() - useUpdates.getState().seenAt > GRACE_MS) await installUpdate();
  } catch (e) {
    // Offline, or no release published yet: stay quiet unless the user asked.
    useUpdates.setState({ status: manual ? "error" : "idle", error: manual ? "Couldn't reach the update server. Check your connection and try again." : null });
    if (!manual) console.debug("update check failed", e);
  }
}

export function announceReady() {
  const v = useUpdates.getState().version;
  showActivity({
    id: "update-ready",
    priority: 58,
    ttl: 9000,
    width: 320,
    left: <RefreshCw size={14} className="text-[var(--accent)]" />,
    center: <span className="text-[12px] font-medium text-ink-2">Version {v} is ready</span>,
    right: <span className="rounded-full bg-ink px-2 py-[2px] text-[10.5px] font-semibold text-black">Restart</span>,
    onClick: openUpdateSheet,
  });
}

/** Installs the downloaded update. On Windows this closes the app and the installer reopens it. */
export async function installUpdate() {
  if (!pending) return;
  if (useUpdates.getState().status !== "ready") await download();
  try {
    await pending.install();
  } catch (e) {
    useUpdates.setState({ status: "error", error: String(e) });
  }
}

/** Notices that this version is newer than the one that ran last time, and offers what's new. */
async function noticeUpdated() {
  const v = await getVersion().catch(() => null);
  if (!v) return;
  const { lastRunVersion } = useUpdates.getState();
  const { seenVersion } = useUpdates.getState();
  useUpdates.setState({ lastRunVersion: v });
  // Versions before 0.9.3 didn't note what ran, but they did note the update they found: that's us.
  const updated = lastRunVersion ? compareVersions(v, lastRunVersion) > 0 : seenVersion === v;
  // First run ever: nothing was updated (onboarding says hello instead).
  if (!updated || !notesFor(v)) return;
  useUpdates.setState({ whatsNew: v });
  setTimeout(
    () =>
      showActivity({
        id: "whats-new",
        priority: 40,
        ttl: 9000,
        width: 320,
        left: <span className="block h-1.5 w-1.5 rounded-full bg-[var(--accent)] shadow-[0_0_8px_var(--accent)]" />,
        center: <span className="text-[12px] font-medium text-ink-2">Updated to {v}</span>,
        right: <span className="text-[11px] font-semibold text-ink">What's new</span>,
        onClick: () => void openWhatsNew(v),
      }),
    4000,
  );
}

/** Starts the schedule (packaged app only: the dev app has nothing to update to). */
export function startUpdateLoop() {
  if (!isTauri) return () => {};
  void noticeUpdated();
  if (import.meta.env.DEV) return () => {};
  const first = setTimeout(() => void checkForUpdates(false, true), 20_000);
  const every = setInterval(() => void checkForUpdates(), 12 * 3_600_000);
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}

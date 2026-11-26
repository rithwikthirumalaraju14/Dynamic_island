/**
 * The demo's stand-in for Windows. The island in demo.html is the real app; this answers the
 * calls it makes to "native" code and sends it the events Windows would (a track playing, system
 * stats, a coding agent asking for permission, something being copied). The landing page asks
 * for scenes through postMessage; the island reports its shape back so the page can make only
 * the notch clickable.
 */
import { emitLocal, setLocalBackend, type AgentAsk, type AgentEvent, type MediaState } from "@app/lib/bridge";
import { addEvent, deleteEvent, EVENT_COLORS, useCalendar } from "@app/state/calendar";
import { useDevices } from "@app/state/devices";
import { useAgents } from "@app/state/agents";
import { showActivity, useActivities } from "@app/state/activities";
import { Check, Download } from "lucide-react";
import { useIsland } from "@app/state/island";
import { PALETTES, usePet } from "@app/state/pet";
import { useSettings, type PetKind } from "@app/state/settings";
import { useStash } from "@app/state/stash";
import { startPrompter, stopPrompter, usePrompter } from "@app/state/teleprompter";
import { useTimer } from "@app/state/timer";
import { useTodos } from "@app/state/todos";
import { useTour } from "@app/state/tour";
import { useWellness } from "@app/state/wellness";
import { albumArt } from "./art";

/** Messages between the landing page and this frame. */
export type ToDemo =
  | { type: "scene"; name: Scene }
  | { type: "task"; text: string }
  /** Run through every scene once, quickly, while the welcome screen covers the page. */
  | { type: "warm" }
  | { type: "save"; file?: string; url?: string }
  | { type: "toast"; app: string; title: string; body: string }
  /** Something dragged over the notch from the page: enter (the drop zone shows) or drop. */
  | { type: "drag"; phase: "enter" | "drop" | "leave"; file?: string; url?: string }
  | { type: "clip"; text: string; source?: string }
  | { type: "pet"; kind: PetKind }
  | { type: "open"; tab: string }
  | { type: "close" }
  | { type: "blur" };
/**
 * What the notch shows, one per part of the page. Each is a whole state: setting one clears
 * whatever the others put there, so scrolling up or down always lands on the right notch.
 */
export type Scene =
  | "idle" | "music" | "music-open" | "agent" | "meeting" | "focus" | "reminder" | "copied" | "clipboard-open"
  | "stash-open" | "activity" | "activity-open" | "prompter" | "pet-out" | "download";

export type FromDemo =
  | { type: "ready" }
  | { type: "rect"; rect: { x: number; y: number; w: number; h: number } | null; mode: string }
  | { type: "mode"; mode: string }
  | { type: "agent"; step: "idle" | "start" | "reading" | "asking" | "edited" | "denied" | "done" }
  | { type: "download" }
  | { type: "warmed" }
  /** The visitor pressed something in the notch: the page leaves it alone until it closes. */
  | { type: "user" };

const post = (m: FromDemo) => window.parent !== window && window.parent.postMessage({ from: "island-demo", ...m }, location.origin);

// ───────────────────────── music ─────────────────────────

const TRACKS = [
  { title: "Midnight Drive", artist: "Luna Park", album: "City Lights", durationMs: 214_000 },
  { title: "Paper Planes", artist: "Hollow Coast", album: "Tidal", durationMs: 187_000 },
  { title: "Neon Bloom", artist: "Vera Lin", album: "Afterglow", durationMs: 236_000 },
];
let track = 0;
let media: MediaState = {
  active: true,
  ...TRACKS[0],
  appId: "Spotify.exe",
  playing: true,
  positionMs: 52_000,
  sampledAt: Date.now(),
  canNext: true,
  canPrev: true,
  canSeek: true,
  artwork: albumArt(0),
};
const position = () => (media.playing ? media.positionMs + (Date.now() - media.sampledAt) : media.positionMs);
function sendMedia(patch: Partial<MediaState>) {
  media = { ...media, positionMs: position(), sampledAt: Date.now(), ...patch };
  emitLocal("media://update", media);
}
function setTrack(i: number) {
  track = (i + TRACKS.length) % TRACKS.length;
  sendMedia({ ...TRACKS[track], positionMs: 0, playing: true, artwork: albumArt(track) });
}

let volume = { level: 0.62, muted: false };

// ───────────────────────── a coding agent ─────────────────────────

const SESSION = "demo-claude";
const base: AgentEvent = {
  source: "claude", title: "Claude Code", body: "", project: "web-app", kind: "info", at: 0, session: SESSION,
  tool: "", detail: "", file: "", window: 0, host: "", category: "other", added: 0, removed: 0, branch: "main",
  failed: false, preview: "", transcript: "",
};
const agentEvent = (e: Partial<AgentEvent>) => emitLocal("agent://notify", { ...base, at: Date.now(), ...e });
let agentTimers: ReturnType<typeof setTimeout>[] = [];
let agentRunning = false;
const later = (ms: number, fn: () => void) => agentTimers.push(setTimeout(fn, ms));

const EDIT = `+ import rateLimit from "express-rate-limit";
+ const limiter = rateLimit({ windowMs: 60_000, max: 5 });
- router.post("/login", login);
+ router.post("/login", limiter, login);`;

function runAgent() {
  if (agentRunning) return;
  agentRunning = true;
  agentTimers.forEach(clearTimeout);
  agentTimers = [];
  post({ type: "agent", step: "start" });
  agentEvent({ kind: "start", body: "Add rate limiting to the login route" });
  later(1300, () => {
    post({ type: "agent", step: "reading" });
    agentEvent({ kind: "tool", tool: "Read", category: "read", file: "src/auth/login.ts", detail: "Read login.ts" });
  });
  later(2500, () => agentEvent({ kind: "tool", tool: "Grep", category: "search", detail: "Searched for “rateLimit”" }));
  later(3800, () => {
    post({ type: "agent", step: "asking" });
    const ask: AgentAsk = {
      id: `ask-${Date.now()}`, session: SESSION, source: "claude", project: "web-app", kind: "permission", tool: "Edit",
      title: "Edit src/auth/login.ts", description: "Add a rate limiter in front of the login handler",
      command: "", file: "src/auth/login.ts", preview: EDIT, questions: [], canAlways: true, at: Date.now(), window: 0, host: "",
    };
    emitLocal("agent://ask", ask);
  });
}

/** Back to before the agent started: no session, no question, nothing pending. */
function resetAgent() {
  agentTimers.forEach(clearTimeout);
  agentTimers = [];
  agentRunning = false;
  const a = useAgents.getState();
  Object.keys(a.asks).forEach((id) => a.removeAsk(id));
  Object.keys(a.sessions).forEach((id) => a.dismiss(id));
  post({ type: "agent", step: "idle" });
}

function onAnswer(allow: boolean) {
  if (allow) {
    later(700, () => {
      post({ type: "agent", step: "edited" });
      agentEvent({ kind: "tool", tool: "Edit", category: "edit", file: "src/auth/login.ts", detail: "Edited login.ts", added: 18, removed: 4, preview: EDIT });
    });
    later(2600, () => {
      post({ type: "agent", step: "done" });
      agentEvent({ kind: "done", body: "Rate limiting added to /login. Tests pass." });
      agentRunning = false;
    });
  } else {
    later(600, () => {
      post({ type: "agent", step: "denied" });
      agentEvent({ kind: "done", body: "Stopped: you denied the edit" });
      agentRunning = false;
    });
  }
}

// ───────────────────────── the stand-in backend ─────────────────────────

/** The Workshop, pretended: what it would make of the files, a moment later. */
function workshopRun(job: { id: string; action: string; files: string[]; options: { preset?: string; format?: string } }) {
  const before = job.files.length * 2_400_000;
  const factor = job.options.preset === "small" ? 0.12 : job.options.preset === "best" ? 0.55 : 0.28;
  return new Promise((resolve) =>
    setTimeout(() => {
      if (job.action === "ocr") return resolve({ id: job.id, outputs: [], before: 0, after: 0, text: "Launch plan for Monday\nShip the landing page by 6 pm", note: null, skipped: [] });
      const ext = job.action === "image.convert" ? job.options.format ?? "png" : job.action.startsWith("pdf") || job.action === "images.pdf" ? "pdf" : "jpg";
      const outputs = job.files.map((f) => ({ path: f.replace(/\.[^.]+$/, `-small.${ext}`), bytes: Math.round(2_400_000 * factor) }));
      resolve({ id: job.id, outputs, before, after: outputs.reduce((a, o) => a + o.bytes, 0), text: null, note: null, skipped: [] });
    }, 1400),
  );
}

function backend(cmd: string, args?: Record<string, unknown>): unknown {
  switch (cmd) {
    case "workshop_probe":
      return (args?.files as string[]).map((f) => {
        const ext = (f.split(".").pop() ?? "").toLowerCase();
        const kind = ext === "pdf" ? "pdf" : ["jpg", "jpeg", "png", "webp", "heic"].includes(ext) ? "image" : ["mp4", "mov"].includes(ext) ? "video" : ["docx", "xlsx", "pptx"].includes(ext) ? "office" : "other";
        return { path: f, name: f.split(/[\/]/).pop(), ext, bytes: 2_400_000, kind, pages: kind === "pdf" ? 12 : null, locked: false };
      });
    case "workshop_run":
      return workshopRun(args?.job as never);
    case "set_hit_rect": {
      post({ type: "rect", rect: (args?.rect as { x: number; y: number; w: number; h: number } | null) ?? null, mode: useIsland.getState().mode });
      return null;
    }
    case "media_control": {
      const a = args?.action;
      if (a === "toggle") sendMedia({ playing: !media.playing });
      else if (a === "play") sendMedia({ playing: true });
      else if (a === "pause") sendMedia({ playing: false });
      else if (a === "next") setTrack(track + 1);
      else if (a === "prev") position() > 3000 ? sendMedia({ positionMs: 0 }) : setTrack(track - 1);
      else if (a === "seek") sendMedia({ positionMs: Number(args?.value) || 0 });
      return null;
    }
    case "get_volume":
      return volume;
    case "set_volume":
      volume = { level: Math.max(0, Math.min(1, Number(args?.level) || 0)), muted: false };
      emitLocal("audio://volume", volume);
      return null;
    case "set_mute":
      volume = { ...volume, muted: !!args?.muted };
      emitLocal("audio://volume", volume);
      return null;
    case "answer_agent": {
      const d = args?.decision as { behavior?: string } | undefined;
      onAnswer(d?.behavior === "allow");
      return true;
    }
    case "fetch_link_meta": {
      const url = String(args?.url ?? "");
      const m = LINKS.find((l) => url.startsWith(l.url));
      return m ? { url, title: m.title, description: m.desc, siteName: m.site } : { url };
    }
    case "file_meta":
      return ((args?.paths as string[]) ?? []).map((path) => {
        const name = path.split(/[\/]/).pop() ?? path;
        const ext = (name.split(".").pop() ?? "").toLowerCase();
        return { path, name, ext, isDir: false, size: FILE_SIZES[name] ?? 1_480_000, exists: true, modified: Date.now() - 3_600_000 };
      });
    case "reveal_path":
    case "open_path":
      return null;
    case "open_url":
      window.open(String(args?.url), "_blank", "noopener");
      return null;
    default:
      return undefined;
  }
}

// ───────────────────────── a lived-in island ─────────────────────────

const LINKS = [
  { url: "https://www.figma.com/file/launch-site", title: "Launch site · Figma", desc: "Design file for the new website", site: "Figma" },
  { url: "https://github.com/thegrandeur/my-island/pull/42", title: "Add rate limiting to /login #42", desc: "Pull request", site: "GitHub" },
  { url: "https://docs.google.com/document/d/q4-roadmap", title: "Q4 roadmap", desc: "Google Docs", site: "Google Docs" },
  { url: "https://www.notion.so/team/launch-checklist", title: "Launch checklist", desc: "Notion", site: "Notion" },
];
const FILES = ["C:/Users/you/Documents/Q4 Launch Plan.pdf", "C:/Users/you/Documents/Brand Guidelines.pdf", "C:/Users/you/Downloads/Invoice October.pdf", "C:/Users/you/Documents/Pitch deck.pptx"];
const FILE_SIZES: Record<string, number> = { "Q4 Launch Plan.pdf": 2_400_000, "Brand Guidelines.pdf": 8_100_000, "Invoice October.pdf": 186_000, "Pitch deck.pptx": 12_600_000, "Contract signed.pdf": 940_000 };

/** A rounded app tile with the app's first letter, as a notification icon. */
const APP_TINT: Record<string, string> = { Teams: "#5b5fc7", Outlook: "#0f6cbd", Slack: "#4a154b", WhatsApp: "#25d366", Calendar: "#3fe0b0" };
const appIcon = (app: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${APP_TINT[app] ?? "#8b7bff"}"/><text x="32" y="43" font-family="Segoe UI, sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">${app[0]}</text></svg>`)}`;
let toastId = 1;
function toast(app: string, title: string, body: string) {
  if (warming) return;
  emitLocal("notify://toast", { id: toastId++, app, appId: app, title, body, icon: appIcon(app), kind: "message", at: Date.now() });
}

function seed() {
  const now = new Date();
  const at = (h: number, m = 0, dayOffset = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, h, m).getTime();
  const todos = useTodos.getState();
  ["Ship the landing page today 6pm !high #work", "Call Mom tomorrow 7pm", "Book flights for the trip fri", "Water the plants"].forEach((t) => todos.quickAdd(t));
  const soon = Math.ceil((Date.now() + 25 * 60_000) / (15 * 60_000)) * 15 * 60_000;
  addEvent({ title: "Design review", start: soon, end: soon + 45 * 60_000, allDay: false, repeat: "none", remind: [10], color: EVENT_COLORS[0], link: "https://teams.microsoft.com" });
  addEvent({ title: "Gym", start: at(19), end: at(20), allDay: false, repeat: "none", remind: [15], color: EVENT_COLORS[2] });
  const stash = useStash.getState();
  [
    ["npm run build && npm run deploy", "Windows Terminal"],
    ["#8B7BFF", "Figma"],
    ["https://island.thegrandeur.studio", "Chrome"],
    ["Meeting moved to 4:30, same link", "Slack"],
  ].forEach(([text, source]) => stash.addClip(text, { source }));
  void stash.addFiles(FILES).then(() => LINKS.forEach((l) => stash.addLink(l.url)));
  toast("Outlook", "Flight to Goa", "Check-in is open for Friday's flight");
  toast("Teams", "Priya Sharma", "Can you review the PR before standup?");
  stash.addNote("- [x] Pick a name\n- [x] Draw the pet\n- [ ] Launch the beta\n\nMy Island goes live this week.", "Launch checklist");
  useDevices.setState({ devices: [{ name: "AirPods Pro", connected: true, battery: 76, kind: "le" }, { name: "MX Master 3S", connected: true, battery: 42, kind: "le" }], loaded: true });
}

function stats() {
  let cpu = 14;
  const tick = () => {
    cpu = Math.max(4, Math.min(48, cpu + (Math.random() - 0.5) * 9));
    emitLocal("stats://update", {
      cpu, cores: Array.from({ length: 8 }, () => Math.max(2, cpu + (Math.random() - 0.5) * 20)),
      memUsed: 7.4 * 2 ** 30 + Math.random() * 2 ** 28, memTotal: 16 * 2 ** 30, swapUsed: 0, swapTotal: 4 * 2 ** 30,
      netDown: 40_000 + Math.random() * 400_000, netUp: 8_000 + Math.random() * 60_000, diskUsed: 312 * 2 ** 30, diskTotal: 512 * 2 ** 30,
      uptime: 3 * 3600 + Math.floor(performance.now() / 1000), processes: 214,
      battery: { present: true, percent: 82, charging: false, plugged: false, secondsLeft: 4 * 3600 },
    });
  };
  tick();
  setInterval(tick, 2000);
}

const PET_NAMES: Record<PetKind, string> = { cat: "Tom", dog: "Biscuit", panda: "Bao", orb: "Nova" };

let current: Scene | null = null;
/** While true the scenes run for show only: no notifications are added, nothing is kept. */
let warming = false;

const WARM_ORDER: Scene[] = ["music", "music-open", "clipboard-open", "stash-open", "activity", "activity-open", "prompter", "agent", "meeting", "focus", "reminder", "copied", "pet-out", "download", "idle"];

/** First time through, every scene pays for its code, icons and layout. Doing that once up front,
 *  hidden behind the welcome screen, keeps scrolling smooth later. */
function warmUp() {
  warming = true;
  let i = 0;
  const next = () => {
    if (i >= WARM_ORDER.length) {
      warming = false;
      current = null;
      apply("idle");
      useIsland.getState().collapse();
      // A visitor's first tap opens Home, not the last screen the warm-up went through.
      useIsland.setState({ active: "home", route: null });
      post({ type: "warmed" });
      return;
    }
    apply(WARM_ORDER[i++]);
    setTimeout(next, 170);
  };
  next();
}

const SCRIPT_ID = "site-demo";
const SCRIPT =
  "Hi everyone, thanks for joining. I'll keep this quick.\n\n" +
  "This week we shipped the new website, the beta opens on Monday, and we finally have a cat in the notch.\n\n" +
  "Next up: feedback from the first hundred users, a few bug fixes, and a lot of coffee. Questions?";

let toastTimers: ReturnType<typeof setTimeout>[] = [];
const MORE_TOASTS: [string, string, string][] = [
  ["Slack", "#launch", "We're live! 🎉 The beta link works"],
  ["WhatsApp", "Mom", "Did you eat? 🍲"],
  ["Teams", "Design review", "Starting now · Join from the notch"],
];

/** "Copied from Notepad": the latest clip, held in the pill while the page is on the copies. */
function showCopied() {
  const clip = useStash.getState().items.find((i) => i.kind === "clip");
  if (!clip || clip.kind !== "clip") return;
  const n = useStash.getState().items.filter((i) => i.kind === "clip").length;
  showActivity({
    id: "site-copied",
    priority: 96,
    ttl: 1e9,
    width: 340,
    opens: "clipboard",
    left: (
      <span className="grid h-7 w-7 place-items-center rounded-full bg-[#ffc94a]/20 text-[#ffc94a]">
        <Check size={14} strokeWidth={3} />
      </span>
    ),
    center: (
      <span className="flex min-w-0 flex-col items-center leading-tight">
        <span className="text-[11px] text-ink-3">Copied from {clip.clip.source ?? "Chrome"}</span>
        <span className="max-w-[200px] truncate text-[12px] font-semibold text-ink">{clip.clip.text}</span>
      </span>
    ),
    right: <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10.5px] font-semibold text-ink-2">{n} saved</span>,
  });
}
const MEETING = "Standup with the team";

/** Puts the notch in exactly this state (and nothing else from other scenes). */
function apply(name: Scene) {
  if (name === current) return;
  current = name;
  const island = useIsland.getState();
  // Scenes that show the notch open on a tab: pinned (sticky), so it stays open without the cursor.
  let openTab = "";
  const OPEN: Partial<Record<Scene, string>> = { "clipboard-open": "clipboard", "music-open": "media", "stash-open": "stash", "activity-open": "alerts" };
  const prompter = usePrompter.getState();
  if (name !== "prompter" && prompter.phase !== "idle") stopPrompter();
  if (OPEN[name]) openTab = OPEN[name]!;
  else if (name === "prompter") {
    if (!prompter.scripts.some((x) => x.id === SCRIPT_ID)) usePrompter.setState({ scripts: [{ id: SCRIPT_ID, title: "Monday update", text: SCRIPT, updatedAt: Date.now() }, ...prompter.scripts] });
    usePrompter.setState({ activeId: SCRIPT_ID, voice: false });
    startPrompter();
  } else if (island.mode === "expanded") island.collapse();

  // Notifications arrive one by one while the Activity part is on screen.
  toastTimers.forEach(clearTimeout);
  toastTimers = [];
  // Leaving it: a notification still showing in the pill would cover the next part's notch.
  // (Phones only: the page around the desktop notch is left exactly as it was.)
  if (name !== "activity" && name !== "activity-open" && !window.parent.matchMedia("(min-width: 1024px) and (pointer: fine)").matches) useActivities.getState().dismiss("toast");
  if (name === "activity" && !warming) MORE_TOASTS.forEach(([app, title, body], i) => toastTimers.push(setTimeout(() => current === "activity" && toast(app, title, body), 500 + i * 1700)));

  // Music only plays in the music part of the page.
  if (name === "music" || name === "music-open") sendMedia({ active: true, ...TRACKS[track], playing: true, artwork: albumArt(track) });
  else if (media.active) {
    media = { ...media, active: false, playing: false };
    emitLocal("media://update", media);
  }

  if (name === "agent") {
    resetAgent();
    runAgent();
  } else if (agentRunning || Object.keys(useAgents.getState().sessions).length) resetAgent();

  const cal = useCalendar.getState();
  if (name === "meeting") {
    if (!cal.events.some((e) => e.title === MEETING)) {
      const start = Date.now() + 4 * 60_000 + 30_000;
      addEvent({ title: MEETING, start, end: start + 15 * 60_000, allDay: false, repeat: "none", remind: [5], color: EVENT_COLORS[1], link: "https://teams.microsoft.com" });
    }
  } else cal.events.filter((e) => e.title === MEETING).forEach((e) => deleteEvent(e.id));

  const timer = useTimer.getState();
  if (name === "focus") !timer.running && timer.start(25, "Focus");
  else if (timer.running) timer.stop();

  useWellness.getState().set({ due: name === "reminder" ? "water" : null });
  useSettings.setState({ showPetInPill: name !== "pet-out" });

  // Open last, once the music, files and notifications it shows are in place.
  if (openTab) setTimeout(() => {
    if (current !== name) return;
    // Saved opens on Files: the PDFs are the first thing in view (with all items, the links come
    // first and push the documents below the fold).
    useIsland.getState().expand(openTab, openTab === "stash" ? "files" : null, true);
  }, 60);

  if (name === "copied") showCopied();
  else useActivities.getState().dismiss("site-copied");

  if (name === "download")
    showActivity({
      id: "site-download",
      priority: 95,
      ttl: 1e9,
      width: 330,
      left: <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-black"><Download size={14} strokeWidth={2.4} /></span>,
      center: (
        <span className="flex flex-col items-center leading-tight">
          <span className="text-[12px] font-semibold text-ink">Take me home?</span>
          <span className="text-[10.5px] text-ink-3">Free beta · Windows 10 &amp; 11</span>
        </span>
      ),
      right: <span className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-black">Get it</span>,
      onClick: () => post({ type: "download" }),
    });
  else useActivities.getState().dismiss("site-download");
}

/** Called before the app renders: seed state, plug in the backend, listen to the page. */
export function startDemo() {
  // A visitor has seen enough onboarding by the time they reach this page.
  useTour.setState({ onboarding: "done", offered: true });
  useSettings.setState({ sounds: false, expandOnHover: false, linkPreviews: true, onboarded: true, mirrorNotifications: true });
  setLocalBackend(backend);
  window.addEventListener("pointerdown", () => post({ type: "user" }), true);
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    const m = e.data as ToDemo;
    if (m.type === "warm") warmUp();
    else if (m.type === "scene") warming || apply(m.name);
    else if (m.type === "clip") {
      emitLocal("clipboard://changed", { text: m.text, files: [], source: m.source ?? "Chrome", sourceIcon: null, image: null });
      if (current === "copied") setTimeout(showCopied, 50);
    }
    else if (m.type === "pet") usePet.getState().set({ kind: m.kind, palette: PALETTES[m.kind][0].id, name: PET_NAMES[m.kind] });
    else if (m.type === "open") useIsland.getState().expand(m.tab);
    else if (m.type === "task") {
      // Quietly: it's waiting in Plan when the visitor opens the notch.
      useTodos.getState().quickAdd(m.text);
    }
    else if (m.type === "save") {
      if (m.file) void useStash.getState().addFiles([m.file]);
      if (m.url) useStash.getState().addLink(m.url);
    } else if (m.type === "toast") toast(m.app, m.title, m.body);
    else if (m.type === "drag")
      emitLocal("island://drag", { phase: m.phase, kind: m.file ? "files" : "link", count: 1, files: m.file ? [m.file] : [], url: m.url ?? null, text: null });
    else if (m.type === "close") useIsland.getState().collapse();
    else if (m.type === "blur") emitLocal("island://blur", null);
  });
  useIsland.subscribe((s, p) => s.mode !== p.mode && post({ type: "mode", mode: s.mode }));
  // The teleprompter loops while its part of the page is on screen.
  usePrompter.subscribe((s, p) => {
    // At the end of the script it pauses on "The end": start over after a moment.
    if (current === "prompter" && p.phase === "running" && s.phase === "paused" && s.progress >= 1) setTimeout(() => current === "prompter" && startPrompter(), 1500);
  });
  // Once the app has started its listeners, bring the island to life.
  setTimeout(() => {
    seed();
    emitLocal("audio://volume", volume);
    emitLocal("notify://status", "allowed");
    media = { ...media, active: false, playing: false };
    emitLocal("media://update", media);
    stats();
    post({ type: "ready" });
  }, 600);
}

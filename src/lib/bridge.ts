import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface HitRect { x: number; y: number; w: number; h: number }

export interface MediaState {
  active: boolean;
  title: string;
  artist: string;
  album: string;
  appId: string;
  playing: boolean;
  positionMs: number;
  durationMs: number;
  sampledAt: number;
  canNext: boolean;
  canPrev: boolean;
  canSeek: boolean;
  artwork: string | null;
  /** The playing browser tab's address, when it could be read (used for sharper YouTube art). */
  sourceUrl?: string | null;
}

export interface Battery { present: boolean; percent: number; charging: boolean; plugged: boolean; secondsLeft: number | null }

export interface Stats {
  cpu: number;
  cores: number[];
  memUsed: number;
  memTotal: number;
  swapUsed: number;
  swapTotal: number;
  netDown: number;
  netUp: number;
  diskUsed: number;
  diskTotal: number;
  uptime: number;
  processes: number;
  battery: Battery;
}

export interface MonitorInfo { index: number; name: string; width: number; height: number; scale: number; primary: boolean }
export interface LinkMeta { url: string; title?: string; description?: string; image?: string; favicon?: string; siteName?: string }
export interface FileMeta { path: string; name: string; ext: string; isDir: boolean; size: number; exists: boolean; modified?: number }
export interface ClipEvent { text: string | null; files: string[]; source?: string | null; sourceIcon?: string | null
  /** A copied picture, already saved as a PNG. */
  image?: { path: string; width: number; height: number; hash: string } | null;
}
export interface ToastEvent { id: number; app: string; appId: string; title: string; body: string; icon: string | null; kind: "call" | "message"; at: number }
export interface CallState { active: boolean; app: string; meeting: boolean; mic: boolean; camera: boolean; since: number }
/** A permission prompt or question an agent is waiting on (answered from the notch). */
export interface AgentAsk {
  id: string;
  session: string;
  source: string;
  project: string;
  kind: "permission" | "question";
  tool: string;
  title: string;
  description: string;
  command: string;
  file: string;
  preview: string;
  questions: { question: string; header?: string; options: { label: string; description?: string }[]; multiSelect?: boolean }[];
  canAlways: boolean;
  at: number;
  window: number;
  host: string;
}

export interface AskDecision {
  behavior: "allow" | "deny";
  always?: boolean;
  answers?: Record<string, string | string[]>;
  message?: string;
}

export interface AgentEvent {
  source: string;
  title: string;
  body: string;
  project: string;
  kind: "start" | "tool" | "attention" | "done" | "subdone" | "end" | "info";
  at: number;
  session: string;
  tool: string;
  detail: string;
  file: string;
  /** Source terminal/IDE window (HWND), 0 when unknown. */
  window: number;
  host: string;
  /** Kind of step: edit | read | run | search | web | agent | plan | think | other. */
  category: string;
  /** Lines an edit adds / removes. */
  added: number;
  removed: number;
  /** The project's git branch ("" if not a repo). */
  branch: string;
  failed: boolean;
  /** For edits: "- old" / "+ new" lines (a short excerpt). */
  preview: string;
  /** The agent's transcript file ("" if it didn't say). */
  transcript: string;
}
export type NotifyAccess = "pending" | "allowed" | "denied" | "unavailable";
export interface AgentConnection {
  id: string;
  /** We know how to install hooks for it automatically. */
  supported: boolean;
  /** Its config folder exists on this PC, so it's probably installed. */
  detected: boolean;
  /** Our hooks/plugin are in place. */
  connected: boolean;
  /** The file we edit (or would edit). */
  path: string | null;
  /** Caveats, e.g. "only reports when a turn finishes". */
  note: string | null;
}

export interface BetaInfo { beta: boolean; expires: string | null; daysLeft: number | null; feedbackUrl: string | null }
export type DragKind = "files" | "link" | "text" | "unknown";
export interface WorkshopProbe { path: string; name: string; kind: "image" | "pdf" | "video" | "office" | "web" | "other"; ext: string; bytes: number; pages?: number | null; locked?: boolean }
export interface WorkshopOptions { outDir?: string | null; preset?: "small" | "balanced" | "best" | "target" | "1080" | "720" | "480"; targetBytes?: number; keepFormat?: boolean; quality?: number; format?: string; dpi?: number; pages?: string; text?: string; angle?: number }
/** What happened on the Phone sheet's link. */
export interface PhoneEvent { kind: "ask" | "visit" | "download" | "received" | "cancelled" | "left" | "text" | "stopped"; name: string; path: string | null; bytes: number; ip: string | null; device: string | null }
export interface WorkshopJob { id: string; action: string; files: string[]; options: WorkshopOptions }
export interface WorkshopResult { id: string; outputs: { path: string; bytes: number }[]; before: number; after: number; text: string | null; note: string | null; skipped: [string, string][] }

/** `x`/`y`: the pointer in the island's page pixels ("enter", "over", "drop"). */
export interface DragPayload { phase: "enter" | "over" | "leave" | "drop"; kind: DragKind; count: number; files: string[]; url: string | null; text: string | null; x?: number | null; y?: number | null }

interface Events {
  "island://hover": boolean;
  "island://cursor": [number, number];
  "island://side-shift": number;
  "island://side-click": null;
  "keys://locks": { caps: boolean; num: boolean; scroll: boolean };
  "island://side-dropped": { placement: "left" | "right"; pos: number; switched: boolean };
  "island://away": boolean;
  "island://fullscreen": boolean;
  "island://open": string;
  "workshop://progress": { id: string; done: number; total: number; file: string };
  "workshop://files": null;
  "color://picked": string | null;
  /** The colour picker couldn't start (why, in plain words). */
  "color://failed": string;
  "phone://event": PhoneEvent;
  /** A transfer under way: "down" = PC → phone, "up" = phone → PC (bytes). */
  "phone://progress": { dir: "down" | "up"; name: string; done: number; total: number };
  "island://blur": null;
  "media://update": MediaState;
  "stats://update": Stats;
  "clipboard://changed": ClipEvent;
  "brightness://changed": number;
  "island://drag": DragPayload;
  "notify://toast": ToastEvent;
  "notify://status": NotifyAccess;
  "call://state": CallState;
  "agent://notify": AgentEvent;
  "agent://ask": AgentAsk;
  "agent://ask-cancel": { id: string };
  /** Teleprompter voice-follow (speech.rs). */
  "prompter://heard": { text: string; confidence: number; partial: boolean };
  "prompter://listening": boolean;
  "prompter://voice-error": string;
  /** System volume changed anywhere (volume keys, Windows flyout, device switch). */
  "audio://volume": { level: number; muted: boolean };
  /** The output's sound level (0–1), while the meter is on. */
  "audio://level": number;
  /** A click outside the notch while a hanging line is down. */
  "island://outside-click": null;
}

/*
 * In a plain browser (the website's live demo) there is no native side. The demo plugs in a
 * stand-in: it answers calls (`setLocalBackend`) and sends the same events the app would get
 * from Windows (`emitLocal`), so the real UI reacts exactly as it does on a PC.
 */
type LocalBackend = (cmd: string, args?: Record<string, unknown>) => unknown;
let localBackend: LocalBackend | null = null;
const localListeners = new Map<string, Set<(payload: unknown) => void>>();
export const setLocalBackend = (b: LocalBackend) => void (localBackend = b);
export function emitLocal<K extends keyof Events>(event: K, payload: Events[K]) {
  localListeners.get(event)?.forEach((cb) => cb(payload));
}

export function on<K extends keyof Events>(event: K, cb: (payload: Events[K]) => void): () => void {
  if (!isTauri) {
    const set = localListeners.get(event) ?? new Set();
    localListeners.set(event, set);
    const fn = cb as (payload: unknown) => void;
    set.add(fn);
    return () => void set.delete(fn);
  }
  let un: UnlistenFn | undefined;
  let dead = false;
  listen<Events[K]>(event, (e) => cb(e.payload)).then((u) => (dead ? u() : (un = u)));
  return () => {
    dead = true;
    un?.();
  };
}

function call<T>(cmd: string, args?: Record<string, unknown>, fallback?: T): Promise<T> {
  if (!isTauri) {
    const r = localBackend?.(cmd, args);
    return Promise.resolve((r === undefined ? fallback : r) as T);
  }
  return invoke<T>(cmd, args);
}

export const api = {
  /** YouTube Music's web API (search / next / browse), as raw JSON text. */
  musicApi: (endpoint: string, body: unknown) => call<string>("music_api", { endpoint, body }),
  setHitRect: (rect: HitRect | null) => call<void>("set_hit_rect", { rect }),
  setForceInteractive: (value: boolean) => call<void>("set_force_interactive", { value }),
  /** Report clicks outside the notch (while a hanging line is down). */
  setOutsideWatch: (value: boolean) => call<void>("set_outside_watch", { value }),
  listMonitors: () => call<MonitorInfo[]>("list_monitors", undefined, []),
  setMonitor: (index: number) => call<void>("set_monitor", { index }),
  setCompact: (value: boolean) => call<void>("set_compact", { value }),
  /** The window spans the whole monitor width while a big line is down. */
  setWide: (value: boolean) => call<void>("set_wide", { value }),
  /** The hanging lines' shortcuts ("" = none); for each, why it couldn't be used (or null). */
  setLineShortcuts: (shots: string, clips: string, both: string, color: string) => call<(string | null)[]>("set_line_shortcuts", { shots, clips, both, color }, [null, null, null, null]),
  /** Settings → Panel size: null fits the screen, a number is the zoom. */
  setPanelScale: (value: number | null) => call<void>("set_panel_scale", { value }),
  fitWindow: () => call<void>("fit_window"),
  /** Closes My Island completely. */
  quitApp: () => call<void>("quit_app"),
  // ── Workshop: file jobs done on this PC ──
  workshopProbe: (files: string[]) => call<WorkshopProbe[]>("workshop_probe", { files }, []),
  workshopRun: (job: WorkshopJob) => call<WorkshopResult>("workshop_run", { job }),
  workshopQr: (text: string) => call<string>("workshop_qr", { text }),
  workshopUndo: (paths: string[]) => call<void>("workshop_undo", { paths }),
  workshopTakePending: () => call<string[]>("workshop_take_pending", undefined, []),
  setExplorerMenu: (enabled: boolean) => call<void>("set_explorer_menu", { enabled }),
  setVisible: (visible: boolean) => call<void>("set_visible", { visible }),
  focus: () => call<void>("focus_island"),
  setAutohideFullscreen: (value: boolean) => call<void>("set_autohide_fullscreen", { value }),
  media: (action: "toggle" | "play" | "pause" | "next" | "prev" | "seek", value?: number) =>
    call<void>("media_control", { action, value: value ?? null }),
  getVolume: () => call<{ level: number; muted: boolean }>("get_volume", undefined, { level: 0.5, muted: false }),
  setVolume: (level: number) => call<void>("set_volume", { level }),
  /** The sound level meter (for the glow and faces moving with the music). */
  setAudioMeter: (on: boolean) => call<void>("set_audio_meter", { on }),
  setMute: (muted: boolean) => call<void>("set_mute", { muted }),
  setClipboardCapture: (value: boolean) => call<void>("set_clipboard_capture", { value }),
  setClipboardImages: (value: boolean) => call<void>("set_clipboard_images", { value }),
  /** Screen brightness 0–100 (null on screens that don't expose it). */
  getBrightness: () => call<number | null>("get_brightness", undefined, null),
  setBrightness: (level: number) => call<boolean>("set_brightness", { level: Math.round(level) }, false),
  /** Put a saved clipboard image back on the clipboard. */
  clipCopyImage: (path: string) => call<void>("clip_copy_image", { path }),
  /** Delete saved clipboard images that aren't in the history any more. */
  clipPruneImages: (keep: string[]) => call<number>("clip_prune_images", { keep }, 0),
  linkMeta: (url: string) => call<LinkMeta>("fetch_link_meta", { url }, { url }),
  fileMeta: (paths: string[]) => call<FileMeta[]>("file_meta", { paths }, []),
  openPath: (path: string) => call<void>("open_path", { path }),
  revealPath: (path: string) => call<void>("reveal_path", { path }),
  /** Adds https:// to a bare address ("example.com"); "ms-settings:", "mailto:" etc. pass through. */
  /** WebView2 memory target: low while the island has been closed for a while. */
  setMemoryLow: (low: boolean) => call<void>("set_memory_low", { low }),
  openUrl: (url: string) => call<void>("open_url", { url: /^[a-z][a-z0-9+.-]*:/i.test(url.trim()) ? url.trim() : `https://${url.trim()}` }),
  /** A text file's contents for the in-island viewer (capped at 512 KB; binaries refused). */
  readTextFile: (path: string) => call<{ text: string; size: number; truncated: boolean; binary: boolean }>("read_text_file", { path }),
  initDropTarget: () => call<void>("init_drop_target"),
  setCapturePrivacy: (pet: boolean, island: boolean) => call<void>("set_capture_privacy", { pet, island }),
  idleSeconds: () => call<number>("idle_seconds", undefined, 0),
  notifyStatus: () => call<NotifyAccess>("notify_status", undefined, "unavailable"),
  setNotifyEnabled: (value: boolean) => call<void>("set_notify_enabled", { value }),
  claudeCodeConnected: () => call<boolean>("claude_code_connected", undefined, false),
  connectClaudeCode: () => call<string>("connect_claude_code"),
  /** Hand the keyboard back to the app you were in before a shortcut opened the island. */
  restoreFocus: () => call<boolean>("restore_focus", undefined, false),
  /** What a quiet session's transcript says: "interrupted" | "done" | "working" | "unknown". */
  agentTranscriptState: (path: string) => call<string>("agent_transcript_state", { path }, "unknown"),
  /** Your answer to an agent's prompt; false if it already lapsed (the agent asked you itself). */
  answerAgent: (id: string, decision: AskDecision) => call<boolean>("answer_agent", { id, decision }, false),
  /** Every agent the island can hook into, with whether it's installed here and connected. */
  agentConnections: () => call<AgentConnection[]>("agent_connections", undefined, []),
  connectAgent: (id: string) => call<string>("connect_agent", { id }),
  disconnectAgent: (id: string) => call<void>("disconnect_agent", { id }),
  focusSourceWindow: (hwnd: number) => call<boolean>("focus_source_window", { hwnd }, false),
  setBuddyLook: (value: boolean) => call<void>("set_buddy_look", { value }),
  setNotchLook: (value: boolean) => call<void>("set_notch_look", { value }),
  /** 0 = off, 1 = the PC stays awake, 2 = the PC and the screen. */
  setKeepAwake: (mode: number) => call<void>("set_keep_awake", { mode }),
  micMuted: () => call<boolean>("mic_muted", undefined, false),
  toggleMic: () => call<boolean>("toggle_mic", undefined, false),
  quickAction: (name: "lock" | "desktop" | "emoji" | "snip" | "calc") => call<void>("quick_action", { name }),
  lockKeys: () => call<{ caps: boolean; num: boolean; scroll: boolean } | null>("lock_keys", undefined, null),
  setPlacement: (value: "top" | "left" | "right") => call<void>("set_placement", { value }),
  setSidePos: (pos: number) => call<void>("set_side_pos", { pos }),
  /** Dragging the side deck's tab by `dy` page px; returns where it is now (0…1). */
  sideDrag: (dy: number) => call<{ pos: number; shift: number }>("side_drag", { dy }, { pos: 0.5, shift: 0 }),
  sideShift: () => call<number>("side_shift", undefined, 0),
  /** Side deck: hand the tab to Windows' own window drag (it snaps to an edge when dropped). */
  /** `grabX/grabY`: where in the window (page px) the tab was pressed. */
  sideDragStart: (grabX: number, grabY: number) => call<void>("side_drag_start", { grabX, grabY }),
  colorPickStart: () => call<void>("color_pick_start"),
  colorPickInfo: () => call<{ width: number; height: number } | null>("color_pick_info", undefined, null),
  /** The frozen screen, RGBA bytes (raw, so the picker's canvas can read them back). */
  colorPickPixels: () => call<ArrayBuffer>("color_pick_pixels", undefined, new ArrayBuffer(0)),
  colorPickReady: () => call<void>("color_pick_ready"),
  colorPickDone: (hex: string | null) => call<void>("color_pick_done", { hex }),
  /** The picker page couldn't show the screen: close it and say why on the notch. */
  colorPickFailed: (why: string) => call<void>("color_pick_failed", { why }),
  phoneShare: (files: string[]) => call<{ url: string; qr: string }>("phone_share", { files }),
  phoneStop: () => call<void>("phone_stop"),
  /** Text the phone shows under "Text from your PC" (sent over the same encrypted link). */
  phoneTexts: (texts: string[]) => call<void>("phone_texts", { texts }),
  phoneAllow: (ip: string, allow: boolean) => call<void>("phone_allow", { ip, allow }),
  betaInfo: () => call<BetaInfo>("beta_info", undefined, { beta: false, expires: null, daysLeft: null, feedbackUrl: null }),
};

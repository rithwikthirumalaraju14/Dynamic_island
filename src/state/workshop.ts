/**
 * The Workshop: everyday file jobs (shrink, convert, merge, split, text from pictures, QR) done
 * on this PC. Drag files to the island and it fans out into the actions that fit them; drop on
 * one and the pet does the job. See src-tauri/src/workshop.rs for the work itself.
 */
import { create } from "zustand";
import { api, on, type WorkshopOptions, type WorkshopProbe, type WorkshopResult } from "../lib/bridge";
import { persist } from "../lib/persist";
import { useIsland } from "./island";

export type ActionId = "shrink" | "convert" | "video" | "pdf" | "text" | "qr" | "merge" | "pages" | "edit" | "phone" | "stash";

export interface Choice {
  id: string;
  label: string;
  /** Short note under the label ("−70%", "A4"). */
  hint?: string;
  action: string;
  options: WorkshopOptions;
  /** It needs one thing from you first (which pages, a password…): the Workshop asks. */
  ask?: "pages" | "order" | "password" | "newPassword" | "text";
}

export interface FanAction {
  id: ActionId;
  label: string;
  /** What it does, for Settings and tooltips. */
  description: string;
  /** Choices shown when you rest on the bubble; the first is used if you drop on the bubble itself. */
  choices: (files: WorkshopProbe[], p: WorkshopPrefs) => Choice[];
  fits: (files: WorkshopProbe[]) => boolean;
}

const images = (f: WorkshopProbe[]) => f.length > 0 && f.every((x) => x.kind === "image");
const pdfs = (f: WorkshopProbe[]) => f.length > 0 && f.every((x) => x.kind === "pdf");
const videos = (f: WorkshopProbe[]) => f.length > 0 && f.every((x) => x.kind === "video");
/** PDFs that open without a password. */
const openPdfs = (f: WorkshopProbe[]) => pdfs(f) && f.every((x) => !x.locked);
const offices = (f: WorkshopProbe[]) => f.length > 0 && f.every((x) => x.kind === "office");
const webs = (f: WorkshopProbe[]) => f.length > 0 && f.every((x) => x.kind === "web");
export const kb = (bytes: number) => (bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(bytes >= 10_000_000 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);

/** Every action the fan can offer. Users choose which show, and in what order (Settings → Tools). */
export const FAN_ACTIONS: Record<ActionId, FanAction> = {
  shrink: {
    id: "shrink",
    label: "Shrink",
    description: "Make pictures and PDFs smaller to send or upload.",
    fits: (f) => images(f) || openPdfs(f),
    choices: (f, p) => {
      const action = pdfs(f) ? "pdf.shrink" : "image.shrink";
      const base: Choice[] = [
        { id: "balanced", label: "Balanced", hint: "Looks the same", action, options: { preset: "balanced" } },
        { id: "small", label: "Smallest", hint: "For email & chat", action, options: { preset: "small" } },
        { id: "best", label: "Best quality", hint: "Just a bit smaller", action, options: { preset: "best" } },
      ];
      const ordered = [...base.filter((c) => c.id === p.shrinkDefault), ...base.filter((c) => c.id !== p.shrinkDefault)];
      if (action === "image.shrink") for (const t of p.targets) ordered.push({ id: `t${t}`, label: `Under ${kb(t)}`, action, options: { preset: "target", targetBytes: t } });
      return ordered;
    },
  },
  convert: {
    id: "convert",
    label: "Convert",
    description: "Change the format: pictures to JPG/PNG/WEBP, PDFs to Word, pictures or text, Word/Excel/PowerPoint and web pages to PDF.",
    fits: (f) => images(f) || openPdfs(f) || offices(f) || webs(f),
    choices: (f, p) => {
      if (pdfs(f))
        return [
          { id: "word", label: "Word", hint: "Editable .docx", action: "pdf.word", options: {} },
          { id: "jpg", label: "JPG", hint: "A picture a page", action: "pdf.images", options: { format: "jpg", dpi: p.pdfDpi } },
          { id: "png", label: "PNG", hint: "A picture a page", action: "pdf.images", options: { format: "png", dpi: p.pdfDpi } },
          { id: "text", label: "Copy text", hint: "Scans too", action: "pdf.text", options: {} },
        ];
      if (offices(f)) return [{ id: "pdf", label: "PDF", hint: "Uses Office", action: "office.pdf", options: {} }];
      if (webs(f)) return [{ id: "pdf", label: "PDF", hint: "Printed by Edge", action: "web.pdf", options: {} }];
      const exts = new Set(f.map((x) => x.ext));
      const all: Choice[] = [
        { id: "jpg", label: "JPG", hint: "Photos", action: "image.convert", options: { format: "jpg", quality: p.jpegQuality } },
        { id: "png", label: "PNG", hint: "Sharp & lossless", action: "image.convert", options: { format: "png" } },
        { id: "webp", label: "WEBP", hint: "For the web", action: "image.convert", options: { format: "webp" } },
      ];
      // Don't offer the format they're already in (a lone JPG isn't "converted to JPG").
      const useful = all.filter((c) => !(exts.size === 1 && (exts.has(c.id) || (c.id === "jpg" && (exts.has("jpeg") || exts.has("jfif"))))));
      return [...useful.filter((c) => c.id === p.convertDefault), ...useful.filter((c) => c.id !== p.convertDefault)];
    },
  },
  video: {
    id: "video",
    label: "Video",
    description: "Make videos smaller (MP4, keeps their shape), or keep just the sound. Uses Windows' own encoder.",
    fits: videos,
    choices: () => [
      { id: "720", label: "720p", hint: "Chats & email", action: "video.shrink", options: { preset: "720" } },
      { id: "1080", label: "1080p", hint: "Full HD", action: "video.shrink", options: { preset: "1080" } },
      { id: "480", label: "480p", hint: "Smallest", action: "video.shrink", options: { preset: "480" } },
      { id: "audio", label: "Sound only", hint: "M4A", action: "video.audio", options: {} },
    ],
  },
  phone: {
    id: "phone",
    label: "To phone",
    description: "Send files to your phone over Wi-Fi: scan a QR code, nothing goes through the internet.",
    fits: (f) => f.length > 0,
    choices: () => [{ id: "phone", label: "To phone", action: "phone", options: {} }],
  },
  pdf: {
    id: "pdf",
    label: "To PDF",
    description: "Put pictures into one PDF, a page each.",
    fits: images,
    choices: (_f, p) => [{ id: "pdf", label: "One PDF", hint: "A4 pages", action: "images.pdf", options: { quality: p.jpegQuality } }],
  },
  text: {
    id: "text",
    label: "Copy text",
    description: "Read the text in a screenshot or photo and copy it.",
    fits: images,
    choices: () => [{ id: "ocr", label: "Copy text", action: "ocr", options: {} }],
  },
  qr: {
    id: "qr",
    label: "Read QR",
    description: "Read the QR code in a picture and copy what it says.",
    fits: images,
    choices: () => [{ id: "scan", label: "Read QR", action: "qr.scan", options: {} }],
  },
  merge: {
    id: "merge",
    label: "Merge",
    description: "Join several PDFs into one, in the order you dragged them.",
    fits: (f) => openPdfs(f) && f.length > 1,
    choices: () => [{ id: "merge", label: "Merge", action: "pdf.merge", options: {} }],
  },
  pages: {
    id: "pages",
    label: "Pages",
    description: "Split a PDF, rotate it, remove or pull out pages, or put them in a new order.",
    fits: openPdfs,
    choices: () => [
      { id: "split", label: "Split", hint: "A PDF per page", action: "pdf.split", options: {} },
      { id: "rotate", label: "Rotate", hint: "Turn right 90°", action: "pdf.rotate", options: { angle: 90 } },
      { id: "remove", label: "Remove…", hint: "Pick pages", action: "pdf.remove", options: {}, ask: "pages" },
      { id: "keep", label: "Extract…", hint: "Pick pages", action: "pdf.keep", options: {}, ask: "pages" },
      { id: "order", label: "Reorder…", hint: "New order", action: "pdf.reorder", options: {}, ask: "order" },
    ],
  },
  edit: {
    id: "edit",
    label: "Edit",
    description: "Page numbers, a watermark, or a password to open it (and taking one off).",
    fits: pdfs,
    choices: (f) =>
      f.some((x) => x.locked)
        ? [{ id: "unlock", label: "Unlock…", hint: "Needs its password", action: "pdf.unlock", options: {}, ask: "password" }]
        : [
            { id: "numbers", label: "Numbers", hint: "1, 2, 3", action: "pdf.numbers", options: { format: "n" } },
            { id: "of", label: "Page 1 of N", hint: "Bottom right", action: "pdf.numbers", options: { format: "of" } },
            { id: "watermark", label: "Watermark…", hint: "Diagonal text", action: "pdf.watermark", options: {}, ask: "text" },
            { id: "protect", label: "Protect…", hint: "Add a password", action: "pdf.protect", options: {}, ask: "newPassword" },
          ],
  },
  stash: {
    id: "stash",
    label: "Keep",
    description: "Save it in Library, like dropping a file used to.",
    fits: (f) => f.length > 0,
    choices: () => [{ id: "stash", label: "Keep in Library", action: "stash", options: {} }],
  },
};

export const DEFAULT_FAN_ORDER: ActionId[] = ["shrink", "convert", "video", "merge", "pages", "edit", "phone", "pdf", "text", "qr", "stash"];

/** A saved order, with actions added in later versions slotted in where they belong by default. */
function withNewActions(saved: ActionId[] | undefined): ActionId[] {
  const out = (saved ?? []).filter((a) => a in FAN_ACTIONS);
  DEFAULT_FAN_ORDER.forEach((a, i) => {
    if (!out.includes(a)) out.splice(Math.min(i, out.length), 0, a);
  });
  return out;
}

export interface WorkshopPrefs {
  /** Dragging files to the island opens the fan (off: files go straight to Library, as before). */
  fanOnDrag: boolean;
  /** Which actions the fan shows, in order. */
  fanOrder: ActionId[];
  fanHidden: ActionId[];
  /** Dropped in the middle (on the pet) instead of on a bubble. */
  centerAction: ActionId;
  shrinkDefault: "balanced" | "small" | "best";
  /** "Under …" sizes offered by Shrink, in bytes. */
  targets: number[];
  /** Shrinking a PNG photo may turn it into a JPG (far smaller); this keeps PNG as PNG. */
  keepFormat: boolean;
  convertDefault: "jpg" | "png" | "webp";
  jpegQuality: number;
  pdfDpi: number;
  /** "" = next to the original. */
  outDir: string;
  /** Open the folder in Explorer when a job is done. */
  revealWhenDone: boolean;
  /** How long the result card stays on the pill (ms). */
  resultMs: number;
  /** "Open in My Island Workshop" in File Explorer's right-click menu. */
  explorerMenu: boolean;
}

export const DEFAULT_WORKSHOP: WorkshopPrefs = {
  fanOnDrag: true,
  fanOrder: DEFAULT_FAN_ORDER,
  fanHidden: [],
  centerAction: "stash",
  shrinkDefault: "balanced",
  targets: [1_000_000, 500_000],
  keepFormat: false,
  convertDefault: "jpg",
  jpegQuality: 90,
  pdfDpi: 150,
  outDir: "",
  revealWhenDone: false,
  resultMs: 9000,
  explorerMenu: true,
};

export interface WorkshopRecord {
  id: string;
  at: number;
  label: string;
  inputs: string[];
  result: WorkshopResult;
  undone?: boolean;
}

export interface Bubble {
  id: ActionId;
  x: number;
  y: number;
}

interface WorkshopState extends WorkshopPrefs {
  /** The fan, while files are dragged over the island. */
  fan: {
    files: WorkshopProbe[];
    bubbles: Bubble[];
    hover: ActionId | null;
    choice: string | null;
    /** When the pointer settled on `hover` (its choices show after DWELL_MS). */
    dwell: number;
    /** Another action the pointer is passing over: it only takes over after resting there. */
    pending: { id: ActionId; since: number } | null;
    /** Last pointer position (fan px), to re-check a pending switch while the pointer is still. */
    at: { x: number; y: number };
  } | null;
  /** The job running now. */
  job: { id: string; label: string; done: number; total: number; file: string } | null;
  recent: WorkshopRecord[];
  /** Files sent from Explorer's right-click menu, for the Workshop tab to pick up. */
  inbox: WorkshopProbe[];
  /** A job that needs one thing from you first (pages, a password, a watermark's text). */
  ask: { action: FanAction; choice: Choice; files: WorkshopProbe[] } | null;
  /** Files waiting in the Tools → Files tray for you to pick what to do. */
  picked: WorkshopProbe[];
  /** How the last job went, for the card in the Files tool (until you start something else). */
  outcome: { label: string; rec: WorkshopRecord | null; error: string | null } | null;
  setPrefs: (p: Partial<WorkshopPrefs>) => void;
  resetPrefs: () => void;
}

export const useWorkshop = create<WorkshopState>((set) => ({
  ...DEFAULT_WORKSHOP,
  fan: null,
  job: null,
  recent: [],
  inbox: [],
  ask: null,
  picked: [],
  outcome: null,
  setPrefs: (p) => set(p),
  resetPrefs: () => set(DEFAULT_WORKSHOP),
}));

export const hydrateWorkshop = () =>
  persist(useWorkshop, {
    key: "workshop",
    version: 1,
    pick: ({ fan: _f, job: _j, inbox: _i, ask: _a, picked: _p, outcome: _o, setPrefs: _s, resetPrefs: _r, ...rest }) => rest,
    apply: (d) => ({ ...DEFAULT_WORKSHOP, ...d, fanOrder: withNewActions(d.fanOrder) }),
  });

/** The actions the fan shows for these files, in the user's order (at most 5). */
export function actionsFor(files: WorkshopProbe[]): FanAction[] {
  const s = useWorkshop.getState();
  return s.fanOrder.filter((id) => !s.fanHidden.includes(id)).map((id) => FAN_ACTIONS[id]).filter((a) => a.fits(files)).slice(0, 5);
}

/** Every action that fits these files, in the user's order (the Files tool has room for all). */
export function allActionsFor(files: WorkshopProbe[]): FanAction[] {
  const s = useWorkshop.getState();
  return s.fanOrder.map((id) => FAN_ACTIONS[id]).filter((a) => a.id !== "stash" && a.fits(files));
}

/** Add files to the Files tray (no doubles). */
export function addPicked(files: WorkshopProbe[]) {
  useWorkshop.setState((s) => ({ picked: [...s.picked, ...files.filter((f) => !s.picked.some((p) => p.path === f.path))], outcome: null }));
}

/** How far along a job is (0–1), or null while there's nothing to measure yet. */
export function jobPct(job: { done: number; total: number }): number | null {
  if (!job.total) return null;
  // Several files, or one long one (a video) that reports fractions: a real bar.
  if (job.total > 1 || job.done % 1 !== 0) return Math.min(1, job.done / job.total);
  return null;
}

/** Can the Workshop do anything with these files beyond keeping them? */
export const workshopFits = (files: WorkshopProbe[]) => actionsFor(files).some((a) => a.id !== "stash");

// ───────────────────────── the fan's geometry ─────────────────────────

/** The fan's size inside the island (page px). */
export const FAN = { w: 580, h: 300 };
/** Where the pet sits (the centre the bubbles orbit). */
export const FAN_CENTER = { x: FAN.w / 2, y: 62 };
/** The ring the actions sit on: wide and shallow, so it hangs below the notch like a smile. */
export const RING = { rx: 178, ry: 112 };
/** The row of choices along the bottom, shown after resting on an action. */
export const SHELF_Y = FAN.h - 62;

/** Bubbles on a half-ring hanging below the notch, evenly spread. */
export function layoutBubbles(ids: ActionId[]): Bubble[] {
  const n = ids.length;
  // From lower-left round to lower-right; wider spread for more bubbles.
  const spread = n <= 2 ? 70 : n === 3 ? 110 : n === 4 ? 140 : 156;
  return ids.map((id, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const deg = 90 + spread / 2 - t * spread; // 90° = straight down
    const rad = (deg * Math.PI) / 180;
    return { id, x: FAN_CENTER.x + Math.cos(rad) * RING.rx, y: FAN_CENTER.y + Math.sin(rad) * RING.ry };
  });
}

/** The bubble under a point (fan-local px), with a generous catch area. */
export function bubbleAt(bubbles: Bubble[], x: number, y: number): ActionId | null {
  let best: { id: ActionId; d: number } | null = null;
  for (const b of bubbles) {
    const d = Math.hypot(b.x - x, b.y - y);
    if (d < 52 && (!best || d < best.d)) best = { id: b.id, d };
  }
  return best?.id ?? null;
}

/** Width of one choice pill on the shelf (and the gap between them). */
export const CHOICE_W = 98;
const CHOICE_GAP = 6;

/** Where a bubble's choices sit: a row along the bottom of the fan, centred. */
export function choicePositions(_b: Bubble, n: number): { x: number; y: number }[] {
  const total = n * CHOICE_W + (n - 1) * CHOICE_GAP;
  const x0 = FAN.w / 2 - total / 2 + CHOICE_W / 2;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (CHOICE_W + CHOICE_GAP), y: SHELF_Y }));
}

// ───────────────────────── running jobs ─────────────────────────

let seq = 0;
const newId = () => `w${Date.now().toString(36)}${(seq++).toString(36)}`;

export async function runJob(choice: Choice, files: WorkshopProbe[], label: string): Promise<WorkshopRecord | null> {
  const s = useWorkshop.getState();
  const id = newId();
  useWorkshop.setState({ job: { id, label, done: 0, total: files.length, file: files[0]?.name ?? "" } });
  try {
    const result = await api.workshopRun({
      id,
      action: choice.action,
      files: files.map((f) => f.path),
      options: { ...choice.options, outDir: s.outDir || null, keepFormat: s.keepFormat },
    });
    const rec: WorkshopRecord = { id, at: Date.now(), label, inputs: files.map((f) => f.path), result };
    useWorkshop.setState((st) => ({ job: null, recent: [rec, ...st.recent].slice(0, 40) }));
    return rec;
  } catch (e) {
    useWorkshop.setState({ job: null });
    throw e;
  }
}

export function startWorkshopFeeds() {
  // Keep the right-click entry in step with the setting (and pointing at this copy of the app).
  void api.setExplorerMenu(useWorkshop.getState().explorerMenu).catch(() => {});
  const unMenu = useWorkshop.subscribe((s, prev) => {
    if (s.explorerMenu !== prev.explorerMenu) void api.setExplorerMenu(s.explorerMenu).catch(() => {});
  });
  // Launched from the right-click menu: open the Workshop with those files.
  void takeInbox(true);
  const unFiles = on("workshop://files", () => void takeInbox(false));
  const unProgress = on("workshop://progress", (p) => {
    const j = useWorkshop.getState().job;
    if (j && j.id === p.id) useWorkshop.setState({ job: { ...j, done: p.done, total: p.total, file: p.file || j.file } });
  });
  return () => {
    unMenu();
    unFiles();
    unProgress();
  };
}

/** Pick up files handed over from Explorer. At launch we open the Workshop ourselves; a
 *  hand-over to the running app opens it from the native side (which also takes focus). */
async function takeInbox(atLaunch: boolean) {
  const paths = await api.workshopTakePending();
  if (!paths.length) return;
  const files = await api.workshopProbe(paths);
  useWorkshop.setState((s) => ({ inbox: [...s.inbox, ...files] }));
  if (atLaunch) useIsland.getState().expand("workshop", null, true);
}

export async function undoRecord(rec: WorkshopRecord) {
  await api.workshopUndo(rec.result.outputs.map((o) => o.path));
  useWorkshop.setState((s) => ({ recent: s.recent.map((r) => (r.id === rec.id ? { ...r, undone: true } : r)) }));
}

// ───────────────────────── the fan, while files are dragged over it ─────────────────────────

/** Open the fan for these files. */
export function openFan(files: WorkshopProbe[]) {
  const bubbles = layoutBubbles(actionsFor(files).map((a) => a.id));
  useWorkshop.setState({ fan: { files, bubbles, hover: null, choice: null, dwell: 0, pending: null, at: { x: -1, y: -1 } } });
}

export const closeFan = () => useWorkshop.setState({ fan: null });

/** Rest this long on a bubble to see its choices. */
export const DWELL_MS = 320;

/** The pointer moved (fan-local page px). Picks the bubble or choice under it. */
export function fanPointer(x: number, y: number) {
  const s = useWorkshop.getState();
  const fan = s.fan;
  if (!fan) return;
  const now = Date.now();
  const under = bubbleAt(fan.bubbles, x, y);
  const set = (f: Partial<NonNullable<WorkshopState["fan"]>>) => useWorkshop.setState({ fan: { ...fan, at: { x, y }, ...f } });
  const settled = !!fan.hover && !!fan.dwell && now - fan.dwell >= DWELL_MS;
  if (settled && fan.hover) {
    // Passing over another action on the way somewhere doesn't steal the choice: it has to be
    // rested on, like the first one.
    if (under && under !== fan.hover) {
      if (fan.pending?.id === under && now - fan.pending.since >= DWELL_MS * 0.8) return set({ hover: under, choice: null, dwell: now, pending: null });
      if (fan.pending?.id !== under) return set({ pending: { id: under, since: now } });
      return set({});
    }
    const b = fan.bubbles.find((x) => x.id === fan.hover)!;
    const choices = FAN_ACTIONS[fan.hover].choices(fan.files, s);
    let chosen: string | null = null;
    if (choices.length > 1) {
      choicePositions(b, choices.length).forEach((p, i) => {
        if (Math.abs(p.x - x) <= CHOICE_W / 2 + CHOICE_GAP / 2 && Math.abs(p.y - y) <= 30) chosen = choices[i].id;
      });
    }
    // Heading down to the shelf (or on it) the action stays chosen; going back up above it
    // lets go.
    if (chosen || under === fan.hover || y >= b.y - 16) return set({ choice: chosen, pending: null });
    return set({ hover: null, choice: null, dwell: 0, pending: null });
  }
  if (under !== fan.hover) return set({ hover: under, choice: null, dwell: under ? now : 0, pending: null });
  set({});
}

/** What dropping here does: a choice, a bubble's first choice, or the middle (the pet). */
export function fanTarget(x: number, y: number): { action: FanAction; choice: Choice } | null {
  const s = useWorkshop.getState();
  const fan = s.fan;
  if (!fan) return null;
  fanPointer(x, y);
  const f = useWorkshop.getState().fan!;
  if (f.hover) {
    const action = FAN_ACTIONS[f.hover];
    const choices = action.choices(f.files, s);
    const choice = choices.find((c) => c.id === f.choice) ?? choices[0];
    return choice ? { action, choice } : null;
  }
  // On the pet, or anywhere else inside the fan: the middle action (Keep, unless changed).
  const mid = FAN_ACTIONS[s.centerAction];
  if (!mid.fits(f.files)) return null;
  const choice = mid.choices(f.files, s)[0];
  return choice ? { action: mid, choice } : null;
}

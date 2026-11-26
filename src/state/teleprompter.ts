/**
 * Teleprompter: scripts, reading preferences, the current session, and voice-follow.
 *
 * Voice-follow asks Windows to listen only for the next stretch of your script, as short
 * overlapping phrases (see speech.rs): offline, accurate, and light. When one is heard we know
 * which word you're on, and the strip scrolls there. The window of phrases moves along as you go.
 */
import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import { isTauri, on } from "../lib/bridge";
import { persist } from "../lib/persist";
import { play } from "../lib/sound";
import { useIsland } from "./island";
import { toast } from "./toast";

export interface Script {
  id: string;
  title: string;
  text: string;
  updatedAt: number;
}

export type PrompterPhase = "idle" | "countdown" | "running" | "paused";

interface PrompterState {
  scripts: Script[];
  activeId: string | null;
  /** Fixed-speed scrolling, in words per minute. */
  wpm: number;
  fontSize: number;
  /** Follow my voice instead of scrolling at a fixed speed. */
  voice: boolean;

  // session (not saved)
  phase: PrompterPhase;
  countdown: number;
  /** The word you're on (voice-follow), or roughly where the scroll is (fixed speed). */
  wordIndex: number;
  progress: number;
  listening: boolean;
  voiceError: string | null;
  /** Bumped to jump the strip (restart, line nudges, a heard phrase). */
  seekNonce: number;
  /** Voice-follow: when the last phrase was heard, and your measured pace (words per second). */
  heardAt: number;
  pace: number;
  /** What Windows last heard (shown while listening, so it's clear it's working). */
  lastHeard: string;

  set: (p: Partial<PrompterState>) => void;
}

const WELCOME: Script = {
  id: "welcome",
  title: "Try me",
  text:
    "Hi! This is your teleprompter. It sits right under your camera, so when you read from it, you look at your audience.\n\n" +
    "Press Space to pause, and the scroll wheel to go faster or slower. Arrow keys nudge a line back or forward.\n\n" +
    "Turn on Follow my voice and the text keeps pace with you instead: it waits when you stop, and catches up when you skip ahead.\n\n" +
    "While it runs, it's hidden from screen sharing, so only you can see it.",
  updatedAt: Date.now(),
};

export const usePrompter = create<PrompterState>((set) => ({
  scripts: [WELCOME],
  activeId: WELCOME.id,
  wpm: 150,
  fontSize: 26,
  voice: false,
  phase: "idle",
  countdown: 0,
  wordIndex: 0,
  progress: 0,
  listening: false,
  voiceError: null,
  seekNonce: 0,
  heardAt: 0,
  pace: 0,
  lastHeard: "",
  set: (p) => set(p),
}));

export const activeScript = (s = usePrompter.getState()) => s.scripts.find((x) => x.id === s.activeId) ?? s.scripts[0] ?? null;

// ---------- words ----------

/** Lowercase, no punctuation (apostrophes kept): how phrases are compared. */
export const norm = (w: string) => w.toLowerCase().replace(/[“”"‘’`]/g, "'").replace(/[^\p{L}\p{N}']+/gu, "").replace(/^'+|'+$/g, "");

/** The script split into paragraphs of words; `i` numbers words across the whole script. */
export function tokenize(text: string) {
  let i = 0;
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => p.split(/\s+/).map((raw) => ({ raw, w: norm(raw), i: i++ })));
  return { paragraphs, count: i, words: paragraphs.flat() };
}

export const readingMinutes = (text: string, wpm: number) => tokenize(text).count / Math.max(60, wpm);

// ---------- scripts ----------

export function newScript(title = "Untitled script", text = "") {
  const s: Script = { id: crypto.randomUUID(), title, text, updatedAt: Date.now() };
  usePrompter.setState((st) => ({ scripts: [s, ...st.scripts], activeId: s.id }));
  return s.id;
}
export function updateScript(id: string, patch: Partial<Pick<Script, "title" | "text">>) {
  usePrompter.setState((st) => ({ scripts: st.scripts.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: Date.now() } : s)) }));
}
export function deleteScript(id: string) {
  usePrompter.setState((st) => {
    const scripts = st.scripts.filter((s) => s.id !== id);
    return { scripts, activeId: st.activeId === id ? (scripts[0]?.id ?? null) : st.activeId };
  });
}
/** "Use as teleprompter" from a Library doc: reuses a script made from the same doc. */
export function scriptFromDoc(docId: string, title: string, text: string) {
  const id = `doc-${docId}`;
  const exists = usePrompter.getState().scripts.some((s) => s.id === id);
  usePrompter.setState((st) => ({
    scripts: exists ? st.scripts.map((s) => (s.id === id ? { ...s, title, text, updatedAt: Date.now() } : s)) : [{ id, title, text, updatedAt: Date.now() }, ...st.scripts],
    activeId: id,
  }));
  useIsland.getState().expand("prompter", null, true);
}

// ---------- voice-follow ----------

/** How far ahead (in words) we listen, how far back a repeat may land, and when to move on. */
const AHEAD = 90;
const BEHIND = 8;
const REFILL_AFTER = 45;
/** Where in the window a heard stretch may start: just behind you to well ahead. */
const SEARCH_AHEAD = 60;

let scriptWords: string[] = [];
let windowStart = -1;

/** Listen for the script's words from `from` on (Windows recognizes any sequence of them). */
function listenFrom(from: number) {
  const { words } = tokenize(activeScript()?.text ?? "");
  scriptWords = words.map((w) => w.w);
  windowStart = from;
  pendingJump = null;
  const vocab = scriptWords.slice(Math.max(0, from - BEHIND), Math.min(scriptWords.length, from + AHEAD)).filter(Boolean);
  if (vocab.length) void invoke("speech_listen", { words: vocab }).catch(() => {});
}

function stopListening() {
  scriptWords = [];
  windowStart = -1;
  if (isTauri) void invoke("speech_stop").catch(() => {});
}

/**
 * Where a heard stretch of words sits in the script: tries each start near you and walks the
 * heard words along the script, allowing a skipped or misheard word (looks up to 2 ahead).
 * Returns the best start, the last matched word, and how many words matched.
 */
function align(heardWords: string[], cur: number) {
  let best: { start: number; end: number; hits: number } | null = null;
  const from = Math.max(0, cur - BEHIND);
  const to = Math.min(scriptWords.length - 1, cur + SEARCH_AHEAD);
  for (let start = from; start <= to; start++) {
    if (scriptWords[start] !== heardWords[0] && scriptWords[start + 1] !== heardWords[0]) continue;
    let pos = start;
    let hits = 0;
    let end = -1;
    for (const h of heardWords) {
      for (let k = 0; k <= 2 && pos + k < scriptWords.length; k++) {
        if (scriptWords[pos + k] === h) {
          hits++;
          end = pos + k;
          pos = pos + k + 1;
          break;
        }
      }
    }
    if (end < 0) continue;
    // More matches win; on a tie, the one nearest where you are.
    const better = !best || hits > best.hits || (hits === best.hits && Math.abs(start - (cur + 1)) < Math.abs(best.start - (cur + 1)));
    if (better) best = { start, end, hits };
  }
  return best;
}

/** A bigger jump (you skipped ahead) needs a second match near it within this long. */
const CONFIRM_MS = 4000;
/** "Carries on from where you are": the stretch starts within this many words of your spot. */
const CONTINUES = 6;
let pendingJump: { idx: number; at: number } | null = null;

/**
 * Something Windows heard: `partial` while you're still talking, or a finished stretch at a
 * pause. A stretch that carries on from where you are moves you at once (noise almost never lines
 * up with the next words of your script). A jump elsewhere needs a confident, finished match
 * and a second one agreeing, so a pause or background noise can't throw you ahead.
 */
function heard(text: string, confidence: number, partial: boolean) {
  const s = usePrompter.getState();
  if (s.phase !== "running" || !s.voice || !scriptWords.length) return;
  const heardWords = text.split(/\s+/).map(norm).filter((w) => w && w !== "...");
  if (!heardWords.length) return;
  usePrompter.setState({ lastHeard: text });
  const cur = s.wordIndex;
  const next = cur === 0 ? 0 : cur + 1;
  const m = align(heardWords, cur);
  // Enough of it has to line up: most of a short stretch, half of a long one.
  if (!m || m.hits < Math.min(2, heardWords.length) || m.hits < heardWords.length * 0.5) return;
  const continues = Math.abs(m.start - next) <= CONTINUES || (m.start <= next && m.end >= next);
  const now = Date.now();
  if (!continues) {
    if (partial || confidence >= 2) return;
    const p = pendingJump;
    const agrees = p && now - p.at < CONFIRM_MS && m.end >= p.idx - 2 && m.end <= p.idx + 30;
    if (!agrees) {
      pendingJump = { idx: m.end, at: now };
      return;
    }
  }
  pendingJump = null;
  if (m.end <= cur) return; // a repeat of what you just read
  // Your pace: words since the last move over the time between them (smoothed).
  let pace = s.pace;
  const dt = (now - s.heardAt) / 1000;
  if (s.heardAt && dt > 0.25 && dt < 8 && continues) {
    const inst = Math.min(7, (m.end - cur) / dt);
    pace = pace ? pace * 0.6 + inst * 0.4 : inst;
  }
  usePrompter.setState({ wordIndex: m.end, seekNonce: s.seekNonce + 1, heardAt: now, pace });
  if (m.end - windowStart > REFILL_AFTER) listenFrom(m.end);
}

// ---------- session ----------

let countdownTimer: ReturnType<typeof setInterval> | undefined;

export function startPrompter() {
  const s = usePrompter.getState();
  if (!activeScript()?.text.trim()) return toast("Write or paste a script first");
  clearInterval(countdownTimer);
  usePrompter.setState({ phase: "countdown", countdown: 3, wordIndex: 0, progress: 0, voiceError: null, seekNonce: s.seekNonce + 1, heardAt: 0, pace: 0, lastHeard: "" });
  useIsland.getState().expand("prompter", null, true);
  play("tick");
  countdownTimer = setInterval(() => {
    const n = usePrompter.getState().countdown - 1;
    if (n > 0) {
      usePrompter.setState({ countdown: n });
      play("tick");
      return;
    }
    clearInterval(countdownTimer);
    usePrompter.setState({ phase: "running", countdown: 0 });
    play("pop");
    if (usePrompter.getState().voice) listenFrom(0);
  }, 800);
}

export function pausePrompter() {
  const s = usePrompter.getState();
  if (s.phase === "running") {
    usePrompter.setState({ phase: "paused" });
    if (s.voice) stopListening();
  } else if (s.phase === "paused") {
    usePrompter.setState({ phase: "running" });
    if (s.voice) listenFrom(s.wordIndex);
  }
}

export function stopPrompter() {
  clearInterval(countdownTimer);
  stopListening();
  usePrompter.setState({ phase: "idle", countdown: 0, listening: false });
}

export function togglePrompter() {
  const { phase } = usePrompter.getState();
  if (phase === "idle") startPrompter();
  else if (phase === "countdown") stopPrompter();
  else pausePrompter();
}

export function restartPrompter() {
  const s = usePrompter.getState();
  usePrompter.setState({ wordIndex: 0, progress: 0, seekNonce: s.seekNonce + 1 });
  if (s.voice && s.phase === "running") listenFrom(0);
}

/** Turn voice-follow on or off, even mid-read. */
export function setVoice(on: boolean) {
  const s = usePrompter.getState();
  usePrompter.setState({ voice: on, voiceError: null });
  if (s.phase !== "running") return;
  if (on) listenFrom(s.wordIndex);
  else stopListening();
}

export function startPrompterFeeds() {
  const offs = [
    on("prompter://heard", (h) => heard(h.text, h.confidence, h.partial)),
    on("prompter://listening", (v) => usePrompter.setState({ listening: v })),
    on("prompter://voice-error", (message) => {
      usePrompter.setState({ voiceError: message, listening: false, voice: false });
      toast("Voice follow is off — it'll scroll at your speed instead", undefined, "bad");
    }),
  ];
  return () => {
    offs.forEach((f) => f());
    stopPrompter();
  };
}

export const hydratePrompter = () =>
  persist(usePrompter, {
    key: "prompter",
    version: 1,
    pick: (s) => ({ scripts: s.scripts, activeId: s.activeId, wpm: s.wpm, fontSize: s.fontSize, voice: s.voice }),
    apply: (d) => d,
  });

/**
 * The reading strip: the island becomes a wide, short panel right under your camera and the
 * script scrolls up through it. The line you're on sits near the top (closest to the camera)
 * and the rest fades out, via one static mask — no per-line work.
 *
 * Scrolling is a single transform written straight to the DOM from a requestAnimationFrame
 * loop that only runs while it's moving: fixed speed (words per minute), or easing to the word
 * voice-follow last heard. Paused or caught up, nothing runs.
 */
import { AnimatePresence, motion } from "motion/react";
import { Mic, MicOff, Minus, Pause, Play, Plus, RotateCcw, X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { cx } from "../../lib/util";
import { activeScript, pausePrompter, restartPrompter, setVoice, stopPrompter, tokenize, usePrompter } from "../../state/teleprompter";

/** Where the current line sits, from the top of the strip. */
const READ_LINE = 0.3;
/** Voice-follow glide: how far past the last heard word it may run, and for how long. */
const MAX_LEAD = 7;
const GLIDE_FOR_MS = 2500;

function Btn({ label, onClick, children, active }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <button
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cx("grid h-7 w-7 place-items-center rounded-full transition-colors", active ? "bg-[var(--accent)] text-black" : "text-ink-2 hover:bg-white/10 hover:text-ink")}
    >
      {children}
    </button>
  );
}

export function PrompterStrip() {
  const s = usePrompter();
  const script = activeScript(s);
  const { paragraphs, count } = useMemo(() => tokenize(script?.text ?? ""), [script?.text]);
  const view = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const offset = useRef(0);
  const target = useRef(0);

  const measure = () => {
    const v = view.current;
    const c = content.current;
    if (!v || !c) return { pad: 0, max: 1, perWord: 1 };
    const pad = v.clientHeight * READ_LINE;
    const max = Math.max(1, c.scrollHeight - pad - v.clientHeight * (1 - READ_LINE));
    return { pad, max, perWord: max / Math.max(1, count) };
  };

  const paint = () => {
    if (content.current) content.current.style.transform = `translate3d(0, ${-offset.current}px, 0)`;
    const { max } = measure();
    const p = Math.min(1, offset.current / max);
    if (bar.current) bar.current.style.transform = `scaleX(${p})`;
    return p;
  };

  /**
   * Scroll position for word `i`: its line on the reading line, or — if `i` is the last or
   * second-to-last word of its line (you've nearly finished it) — the next line, so it's ready.
   */
  const offsetOfWord = (i: number, ahead = false) => {
    const word = (n: number) => content.current?.querySelector<HTMLElement>(`[data-i="${n}"]`) ?? null;
    const el = word(i);
    const { pad } = measure();
    if (!el) return 0;
    let top = el.offsetTop;
    if (ahead) {
      for (const n of [i + 1, i + 2]) {
        const w = word(n);
        if (w && w.offsetTop > el.offsetTop + 2) {
          top = w.offsetTop;
          break;
        }
      }
    }
    return Math.max(0, top - pad);
  };

  // Jumps: restart, nudges, and words voice-follow heard.
  useEffect(() => {
    const st = usePrompter.getState();
    // Voice-follow lands on the last word you said: once a line is (nearly) done, show the next.
    target.current = offsetOfWord(st.wordIndex, st.voice && st.wordIndex > 0);
    if (st.wordIndex === 0) offset.current = 0;
    paint();
  }, [s.seekNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // The scroll loop.
  useEffect(() => {
    if (s.phase !== "running") return;
    let raf = 0;
    let last = performance.now();
    let lastSave = 0;
    let glideWord = -1;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const st = usePrompter.getState();
      const { perWord, max } = measure();
      if (st.voice) {
        // Between matches, glide on at your measured pace (a few words at most, and only while
        // you're still talking), so it keeps up with fast speakers instead of jumping at pauses.
        const since = now - st.heardAt;
        if (st.wordIndex > 0 && st.pace > 0 && st.heardAt && since < GLIDE_FOR_MS) {
          const lead = Math.min(MAX_LEAD, Math.floor((st.pace * since) / 1000));
          const v = Math.min(count - 1, st.wordIndex + lead);
          if (v !== glideWord) {
            glideWord = v;
            target.current = Math.max(target.current, offsetOfWord(v, true));
          }
        }
        // Ease to the target.
        const d = target.current - offset.current;
        offset.current += d * (1 - Math.exp(-dt * 7));
        if (Math.abs(d) < 0.5) offset.current = target.current;
      } else {
        offset.current = Math.min(max, offset.current + (st.wpm / 60) * perWord * dt);
        target.current = offset.current;
      }
      const p = paint();
      // Share where we are (for the pill and voice handoff) a few times a second, not per frame.
      if (now - lastSave > 300) {
        lastSave = now;
        usePrompter.setState({ progress: p, ...(st.voice ? {} : { wordIndex: Math.round(offset.current / Math.max(0.0001, perWord)) }) });
      }
      if (!st.voice && offset.current >= max) {
        usePrompter.setState({ progress: 1, phase: "paused" });
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [s.phase]);

  // Keyboard: Space pause, ↑/↓ nudge a line, R restart, +/- size, Esc stop.
  useEffect(() => {
    const nudge = (dir: 1 | -1) => {
      const st = usePrompter.getState();
      const { perWord } = measure();
      const lineWords = Math.max(4, Math.round(((s.fontSize * 1.5) / Math.max(0.0001, perWord))));
      const i = Math.max(0, Math.min(count - 1, st.wordIndex + dir * lineWords));
      usePrompter.setState({ wordIndex: i, seekNonce: st.seekNonce + 1 });
      offset.current = offsetOfWord(i);
      paint();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === " ") {
        e.preventDefault();
        pausePrompter();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        nudge(-1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        nudge(1);
      } else if (e.key === "r" || e.key === "R") restartPrompter();
      else if (e.key === "+" || e.key === "=") usePrompter.setState({ fontSize: Math.min(44, usePrompter.getState().fontSize + 2) });
      else if (e.key === "-") usePrompter.setState({ fontSize: Math.max(16, usePrompter.getState().fontSize - 2) });
      else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        stopPrompter();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [count, s.fontSize]); // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll wheel changes the speed (fixed-speed mode).
  const onWheel = (e: React.WheelEvent) => {
    if (s.voice) return;
    const wpm = Math.max(80, Math.min(260, s.wpm + (e.deltaY < 0 ? 5 : -5)));
    usePrompter.setState({ wpm });
  };

  const minutesLeft = Math.max(0, ((1 - s.progress) * count) / Math.max(60, s.wpm));
  const left = minutesLeft >= 1 ? `${Math.floor(minutesLeft)}:${String(Math.round((minutesLeft % 1) * 60)).padStart(2, "0")} left` : `${Math.round(minutesLeft * 60)}s left`;

  return (
    <div className="group relative flex h-full flex-col" onWheel={onWheel}>
      {/* the text */}
      <div
        ref={view}
        className="relative min-h-0 flex-1 overflow-hidden"
        style={{ containerType: "size", maskImage: `linear-gradient(to bottom, transparent 0, rgba(0,0,0,.55) 8%, #000 ${READ_LINE * 100 - 4}%, #000 ${READ_LINE * 100 + 16}%, rgba(0,0,0,.35) 70%, transparent 100%)` }}
      >
        <div ref={content} className="px-10 will-change-transform" style={{ paddingTop: `${READ_LINE * 100}cqh`, paddingBottom: `${(1 - READ_LINE) * 100}cqh` }}>
          {paragraphs.map((p, pi) => (
            <p key={pi} className="mb-[0.7em] font-semibold tracking-[-0.01em] text-ink" style={{ fontSize: s.fontSize, lineHeight: 1.42 }}>
              {p.map((w) => (
                <span key={w.i} data-i={w.i}>
                  {w.raw}{" "}
                </span>
              ))}
            </p>
          ))}
        </div>
        {/* the reading line */}
        <div className="pointer-events-none absolute inset-x-6 h-px bg-gradient-to-r from-transparent via-[var(--accent)]/45 to-transparent" style={{ top: `calc(${READ_LINE * 100}% + ${s.fontSize * 1.42}px)` }} />
      </div>

      {/* 3-2-1 */}
      <AnimatePresence>
        {s.phase === "countdown" && (
          <motion.div key={s.countdown} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }} className="absolute inset-0 grid place-items-center bg-island/70">
            <span className="tabular text-[56px] font-bold text-ink">{s.countdown}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* controls + progress */}
      <div className="flex shrink-0 items-center gap-1 px-3 pb-2.5">
        <Btn label={s.phase === "running" ? "Pause (Space)" : "Resume (Space)"} onClick={pausePrompter}>
          {s.phase === "running" ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
        </Btn>
        <Btn label="Restart (R)" onClick={restartPrompter}>
          <RotateCcw size={13} />
        </Btn>
        <Btn label={s.voice ? "Follow my voice: on" : "Follow my voice: off"} onClick={() => setVoice(!s.voice)} active={s.voice}>
          {s.voice ? <Mic size={13} /> : <MicOff size={13} />}
        </Btn>
        {s.voice ? (
          <span className={cx("ml-1 flex items-center gap-1.5 text-[10.5px]", s.listening ? "text-good" : "text-ink-3")}>
            <span className={cx("h-1.5 w-1.5 rounded-full", s.listening ? "animate-[breathe_1.4s_ease-in-out_infinite] bg-good" : "bg-ink-4")} />
            {s.listening ? (s.lastHeard ? <span className="max-w-[260px] truncate text-ink-3">Heard: “{s.lastHeard}”</span> : "Listening — read at your pace") : s.phase === "paused" ? "Paused" : "Starting the mic…"}
          </span>
        ) : (
          <span className="ml-1 flex items-center gap-0.5 text-[10.5px] text-ink-3">
            <Btn label="Slower" onClick={() => usePrompter.setState({ wpm: Math.max(80, s.wpm - 10) })}>
              <Minus size={12} />
            </Btn>
            <span className="tabular w-[62px] text-center">{s.wpm} wpm</span>
            <Btn label="Faster" onClick={() => usePrompter.setState({ wpm: Math.min(260, s.wpm + 10) })}>
              <Plus size={12} />
            </Btn>
          </span>
        )}
        <span className="tabular ml-auto text-[10.5px] text-ink-3">{s.phase === "paused" && s.progress >= 1 ? "The end" : left}</span>
        <Btn label="Stop (Esc)" onClick={stopPrompter}>
          <X size={13} />
        </Btn>
      </div>
      <div className="mx-4 mb-2 h-[2px] overflow-hidden rounded-full bg-white/8">
        <div ref={bar} className="h-full origin-left rounded-full bg-[var(--accent)]" style={{ transform: "scaleX(0)" }} />
      </div>
    </div>
  );
}

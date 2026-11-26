/**
 * The tutorial layer on top of the expanded island: it dims everything except the spotlighted
 * control, and a small coach card explains it. On "your turn" steps the card waits until you
 * actually do the thing, then moves on by itself.
 */
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronLeft, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cx } from "../lib/util";
import { play } from "../lib/sound";
import { useTour } from "../state/tour";
import { spring } from "../ui/primitives";
import { exitTour, nextStep, prevStep } from "./engine";
import { findTarget } from "./find";
import { levelById } from "./levels";

interface Box { x: number; y: number; w: number; h: number }
const PAD = 5;
const CARD_W = 272;
const EDGE = 8;
const ease = "cubic-bezier(0.25, 1, 0.5, 1)";

function useTargetBox(root: React.RefObject<HTMLDivElement | null>, target: string | undefined, key: string): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    setBox(null);
    if (!target) return;
    const measure = () => {
      const r = root.current?.getBoundingClientRect();
      const el = findTarget(target);
      if (!r || !el) return setBox((b) => (b ? null : b));
      const t = el.getBoundingClientRect();
      if (t.width < 2 || t.height < 2) return setBox((b) => (b ? null : b));
      // Keep it inside the island.
      const x = Math.max(0, t.left - r.left - PAD);
      const y = Math.max(0, t.top - r.top - PAD);
      const next = { x, y, w: Math.min(r.width - x, t.width + PAD * 2), h: Math.min(r.height - y, t.height + PAD * 2) };
      setBox((b) => (b && Math.abs(b.x - next.x) < 0.5 && Math.abs(b.y - next.y) < 0.5 && Math.abs(b.w - next.w) < 0.5 && Math.abs(b.h - next.h) < 0.5 ? b : next));
    };
    measure();
    // Tabs animate in, lists scroll, popovers open: re-measure a few times a second while the step is up.
    const id = setInterval(measure, 120);
    return () => clearInterval(id);
  }, [root, target, key]);
  return box;
}

export function TourOverlay({ width, height }: { width: number; height: number }) {
  const running = useTour((s) => s.running);
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(150);
  const [done, setDone] = useState(false);
  const level = running ? levelById(running.levelId) : null;
  const step = level && running ? level.steps[running.step] : null;
  const key = running ? `${running.levelId}:${running.step}` : "";
  const box = useTargetBox(root, step?.target, key);

  // A "your turn" step finishes itself when the user does the thing.
  const advance = useCallback(() => {
    setDone(true);
    play("success");
    setTimeout(() => {
      setDone(false);
      nextStep();
    }, 750);
  }, []);
  useEffect(() => {
    setDone(false);
    if (!step?.try) return;
    let fired = false;
    const stop = step.try.watch(() => {
      if (fired) return;
      fired = true;
      advance();
    });
    return () => stop();
  }, [key, step, advance]);

  // Esc leaves the tour (before the island's own Esc handler can close the island).
  useEffect(() => {
    if (!running) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      e.preventDefault();
      exitTour();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [running]);

  useLayoutEffect(() => {
    const h = card.current?.getBoundingClientRect().height;
    if (h && Math.abs(h - cardH) > 1) setCardH(h);
  });

  if (!running || !level || !step) return null;
  const last = running.step === level.steps.length - 1;
  const free = !!step.free;

  // Where the card sits.
  let px = (width - CARD_W) / 2;
  let py = (height - cardH) / 2;
  if (box) {
    const below = box.y + box.h + 10;
    const above = box.y - cardH - 10;
    const fitsBelow = below + cardH <= height - EDGE;
    const fitsAbove = above >= EDGE;
    const pref = step.place;
    px = Math.min(width - CARD_W - EDGE, Math.max(EDGE, box.x + box.w / 2 - CARD_W / 2));
    if (pref === "inside" || (!fitsBelow && !fitsAbove && pref !== "side")) {
      // The target is big: the card sits in its bottom-right corner.
      px = Math.min(width - CARD_W - EDGE, box.x + box.w - CARD_W - 10);
      py = Math.min(height - cardH - EDGE, box.y + box.h - cardH - 10);
    } else if (pref === "side") {
      const right = box.x + box.w + 10;
      px = right + CARD_W <= width - EDGE ? right : Math.max(EDGE, box.x - CARD_W - 10);
      py = Math.min(height - cardH - EDGE, Math.max(EDGE, box.y + box.h / 2 - cardH / 2));
    } else if ((pref === "above" && fitsAbove) || (!fitsBelow && fitsAbove)) py = above;
    else py = below;
  }

  const dim = "rgba(7,7,11,0.74)";
  return (
    <div ref={root} className="absolute inset-0 z-50" style={{ pointerEvents: "none" }}>
      {/* The dimmed area: four blocks around the spotlight (so the spotlight itself stays clickable). */}
      {!free &&
        (box ? (
          <>
            {[
              { left: 0, top: 0, width: "100%", height: box.y },
              { left: 0, top: box.y + box.h, width: "100%", height: Math.max(0, height - box.y - box.h) },
              { left: 0, top: box.y, width: box.x, height: box.h },
              { left: box.x + box.w, top: box.y, width: Math.max(0, width - box.x - box.w), height: box.h },
            ].map((s, i) => (
              <div key={i} className="absolute" style={{ ...s, background: dim, pointerEvents: "auto", transition: `all 320ms ${ease}` }} />
            ))}
          </>
        ) : (
          <div className="absolute inset-0" style={{ background: dim, pointerEvents: "auto" }} />
        ))}
      {free && !box && <div className="absolute inset-0" style={{ background: "rgba(7,7,11,0.35)" }} />}
      {/* A soft ring around the spotlight that pulses so the eye finds it. */}
      {box && (
        <div
          className="absolute rounded-[14px]"
          style={{ left: box.x, top: box.y, width: box.w, height: box.h, transition: `all 320ms ${ease}`, boxShadow: "0 0 0 1.5px var(--accent), 0 0 18px 2px color-mix(in oklab, var(--accent) 45%, transparent)" }}
        >
          {!done && <span className="absolute inset-0 animate-ping rounded-[14px] opacity-25" style={{ boxShadow: "0 0 0 2px var(--accent)" }} />}
        </div>
      )}

      <AnimatePresence mode="wait" initial>
        <motion.div
          ref={card}
          key={key}
          data-tour-card
          initial={{ opacity: 0, y: 8, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1, left: px, top: py }}
          exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.1 } }}
          transition={{ ...spring, opacity: { duration: 0.16 } }}
          className="absolute rounded-2xl bg-[#14141b] p-3 shadow-[0_18px_40px_-8px_rgba(0,0,0,0.85)] ring-1 ring-white/12"
          style={{ width: CARD_W, pointerEvents: "auto", left: px, top: py }}
        >
          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-ink-3">
            <span className="min-w-0 truncate">{level.title}</span>
            <span className="tabular ml-auto shrink-0 text-ink-3">
              {running.step + 1} / {level.steps.length}
            </span>
            <button onClick={exitTour} title="Leave the tutorial (Esc)" className="-mr-1 grid h-5 w-5 shrink-0 place-items-center rounded-full text-ink-4 hover:bg-white/10 hover:text-ink">
              <X size={11} />
            </button>
          </div>
          <div className="text-[13.5px] leading-tight font-semibold">{step.title}</div>
          <div className="mt-1 text-[11.5px] leading-snug text-ink-2">{step.body}</div>

          {step.try && (
            <div className={cx("mt-2 flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-[11px] font-medium", done ? "bg-good/15 text-good" : "bg-[var(--accent)]/14 text-[var(--accent-ink)]")}>
              {done ? (
                <>
                  <Check size={12} strokeWidth={3} /> Nice!
                </>
              ) : (
                <>
                  <motion.span animate={{ scale: [1, 1.5, 1] }} transition={{ duration: 1.2, repeat: Infinity }} className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                  {step.try.hint}
                </>
              )}
            </div>
          )}

          <div className="mt-2.5 flex items-center gap-1.5">
            <div className="flex gap-[3px]">
              {level.steps.map((_, i) => (
                <span key={i} className={cx("h-[5px] rounded-full transition-all", i === running.step ? "w-3.5 bg-[var(--accent)]" : i < running.step ? "w-[5px] bg-[var(--accent)]/50" : "w-[5px] bg-white/15")} />
              ))}
            </div>
            <span className="ml-auto flex items-center gap-1">
              {running.step > 0 && (
                <button onClick={prevStep} title="Back" className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink">
                  <ChevronLeft size={14} />
                </button>
              )}
              {step.try && !done ? (
                <button onClick={nextStep} className="h-7 rounded-full px-3 text-[11.5px] font-medium text-ink-3 hover:bg-white/10 hover:text-ink">
                  Skip step
                </button>
              ) : (
                <motion.button whileTap={{ scale: 0.95 }} onClick={nextStep} className="h-7 rounded-full bg-ink px-3.5 text-[11.5px] font-semibold text-black hover:bg-white">
                  {last ? "Finish" : "Next"}
                </motion.button>
              )}
            </span>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/**
 * The guide: once the welcome has turned into the notch, the pet drops out of it on a thread,
 * waves and offers to show you around. Then it sits in the corner and, as you scroll, says in one
 * plain sentence what each part of the page is about, making a face that fits (dancing for
 * music, hammering for Tools, hearts for the download).
 *
 * Sections opt in with `data-guide="what the pet says"` (and `data-guide-pose`); an empty
 * `data-guide` hides it (where another pet already has the stage). Click it for a little hello;
 * the × sends it away for the visit.
 */
import { paletteOf } from "@app/pet/palettes";
import { PetSvg } from "@app/pet/PetSvg";
import type { Pose } from "@app/state/pet";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { reducedMotion } from "./motion";
import { useNotch } from "./notch";

const OFF = "island:guide-off";
const HELLO = "Hi! I'm Tom, I live in the notch up there. Scroll down and I'll show you what we can do together.";
const POKES = ["Hehe, that tickles!", "Psst… try copying some text on this page.", "I'm tiny, but I'm very helpful.", "Purr. Keep scrolling!", "You found me! 🐾"];

type Phase = "wait" | "intro" | "corner" | "gone";

export function Guide() {
  const entered = useNotch((s) => s.entered);
  const [phase, setPhase] = useState<Phase>(() => {
    try {
      return sessionStorage.getItem(OFF) === "1" ? "gone" : "wait";
    } catch {
      return "wait";
    }
  });
  const [line, setLine] = useState(HELLO);
  const [pose, setPose] = useState<Pose>("curious");
  const [hidden, setHidden] = useState(false);
  const [poke, setPoke] = useState<string | null>(null);
  const [hopKey, setHopKey] = useState(0);
  const small = typeof window !== "undefined" && window.innerWidth < 760;
  // On a phone the bubble would sit on what you're reading: it fades after a few seconds and
  // comes back with the next topic (or a tap on the pet).
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    setQuiet(false);
    if (!small || phase !== "corner") return;
    const t = setTimeout(() => setQuiet(true), 6000);
    return () => clearTimeout(t);
  }, [line, poke, hopKey, phase, small]);

  // 1 · out of the notch, once the welcome has become the notch
  useEffect(() => {
    if (phase !== "wait" || !entered) return;
    const t = setTimeout(() => setPhase("intro"), reducedMotion() ? 0 : 450);
    return () => clearTimeout(t);
  }, [entered, phase]);
  // 2 · to the corner when you start scrolling (or after a while)
  useEffect(() => {
    if (phase !== "intro") return;
    setPose("happy");
    const go = () => setPhase("corner");
    const onScroll = () => window.scrollY > 120 && go();
    const t = setTimeout(go, 9000);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener("scroll", onScroll);
    };
  }, [phase]);
  // 3 · in the corner: whichever section is in the middle of the screen decides what it says
  useEffect(() => {
    if (phase !== "corner") return;
    let last = "";
    const pick = () => {
      const mid = window.innerHeight * 0.5;
      const els = [...document.querySelectorAll<HTMLElement>("[data-guide]")];
      const at = els.find((el) => {
        const r = el.getBoundingClientRect();
        return r.top <= mid && r.bottom >= mid;
      });
      const text = at?.dataset.guide ?? "";
      setHidden(!!at && !text);
      if (!text || text === last) return;
      last = text;
      setLine(text);
      setPose(((at?.dataset.guidePose as Pose) || "idle") as Pose);
      setPoke(null);
      setHopKey((k) => k + 1);
    };
    // (On a phone it keeps its hello until you scroll.)
    if (!small || window.scrollY > 60) pick();
    const onScroll = () => requestAnimationFrame(pick);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [phase]);

  if (phase === "wait" || phase === "gone") return null;
  const intro = phase === "intro";
  // On a phone there's no room beside the notch: it comes further down, the bubble goes under
  // it, and the page dims a little behind so the hello is easy to read.
  const phoneIntro = intro && small;
  const say = poke ?? line;
  const dismiss = () => {
    try {
      sessionStorage.setItem(OFF, "1");
    } catch {}
    setPhase("gone");
  };
  const size = small ? 56 : 74;

  return (
    <AnimatePresence>
      {phoneIntro && (
        <motion.div
          key="dim"
          className="fixed inset-0 z-[69] bg-black/55 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setPhase("corner")}
        />
      )}
      {!hidden && (
        <motion.div
          key="guide"
          className="pointer-events-none fixed z-[70]"
          style={intro ? { left: "50%", top: 0 } : { left: small ? 12 : 22, bottom: small ? 12 : 22 }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, y: 20, transition: { duration: 0.2 } }}
        >
          {/* the thread it comes down on, from the notch */}
          {intro && (
            <motion.span
              className="absolute left-0 w-px -translate-x-1/2 bg-gradient-to-b from-white/60 to-white/20"
              style={{ top: 26 }}
              initial={{ height: 0 }}
              animate={{ height: phoneIntro ? 58 : 14 }}
              transition={{ duration: 0.9, ease: [0.22, 1.2, 0.36, 1] }}
            />
          )}
          <motion.div
            layout
            // Just under the notch, with the bubble beside it on the left (clear of the headline).
            className={intro ? "absolute" : "relative"}
            style={phoneIntro ? { top: 82, left: "-43vw", width: "86vw" } : intro ? { top: 36, right: -size / 2 } : undefined}
            initial={intro ? { y: -46, scale: 0.3, rotate: -14 } : { y: 40, scale: 0.6 }}
            animate={{ y: 0, scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 13, mass: 0.8 }}
          >
            <div className={phoneIntro ? "flex flex-col items-center" : intro ? "flex flex-row-reverse items-start gap-3" : "flex items-end gap-2"}>
              <motion.button
                key={hopKey}
                aria-label="Tom, your guide"
                className="pointer-events-auto relative cursor-pointer"
                style={{ width: size, height: size * 0.86 }}
                animate={reducedMotion() ? {} : { y: [0, -14, 0] }}
                transition={{ duration: 0.42, ease: "easeOut" }}
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.92 }}
                onClick={() => {
                  setPoke(POKES[Math.floor(Math.random() * POKES.length)]);
                  setPose("love");
                  setHopKey((k) => k + 1);
                }}
              >
                <span className="absolute inset-x-2 -bottom-1 h-2 rounded-[50%] bg-black/50 blur-[3px]" />
                <PetSvg kind="cat" pose={pose} palette={paletteOf("cat", "")} accessory="none" />
              </motion.button>
              <AnimatePresence mode="popLayout">
                {!quiet && <motion.div
                  key={say}
                  className={
                    "pointer-events-auto relative rounded-2xl bg-[#14141b]/95 px-3.5 py-2.5 text-ink shadow-[0_18px_40px_-14px_rgb(0_0_0/0.9)] ring-1 ring-white/12 backdrop-blur " +
                    (phoneIntro ? "mt-3 w-full text-center text-[14px]" : intro ? "mt-1 w-[min(330px,38vw)] text-left text-[13.5px]" : small ? "mb-10 max-w-[62vw] text-[12px]" : "mb-12 max-w-[300px] text-[13px]")
                  }
                  initial={{ opacity: 0, y: 8, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96, transition: { duration: 0.12 } }}
                  transition={{ type: "spring", stiffness: 420, damping: 30 }}
                >
                  {/* the bubble's tail points at the pet */}
                  <span className={"absolute h-3 w-3 rotate-45 bg-[#14141b] ring-1 ring-white/12 " + (phoneIntro ? "-top-1.5 left-1/2 -translate-x-1/2 [clip-path:polygon(0_0,100%_0,0_100%)]" : intro ? "top-4 -right-1.5 [clip-path:polygon(0_0,100%_0,100%_100%)]" : "bottom-3 -left-1.5 [clip-path:polygon(0_0,0_100%,100%_100%)]")} />
                  <span className="relative leading-snug">{say}</span>
                  {intro && (
                    <span className={"relative mt-2.5 flex items-center gap-2" + (phoneIntro ? " justify-center" : "")}>
                      <button
                        onClick={() => {
                          window.scrollBy({ top: window.innerHeight * 0.9, behavior: "smooth" });
                          setPhase("corner");
                        }}
                        className="rounded-full bg-ink px-3.5 py-1 text-[12.5px] font-semibold text-black hover:bg-white"
                      >
                        Show me ↓
                      </button>
                      <button onClick={dismiss} className="rounded-full px-3 py-1 text-[12.5px] text-ink-3 hover:bg-white/10 hover:text-ink">
                        Not now
                      </button>
                    </span>
                  )}
                  {!intro && (
                    <button title="Send Tom back to the notch" onClick={dismiss} className="absolute -top-2 -right-2 grid h-5 w-5 place-items-center rounded-full bg-[#24242e] text-ink-3 ring-1 ring-white/12 hover:text-ink">
                      <X size={11} />
                    </button>
                  )}
                </motion.div>}
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

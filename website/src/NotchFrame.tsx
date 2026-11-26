import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PetSvg } from "@app/pet/PetSvg";
import { paletteOf } from "@app/pet/palettes";
import { attachFrame, canDemo, liveNotch, send, useNotch } from "./notch";

/** The app's window size (tauri.conf.json): the island lays itself out inside this. */
const W = 760;
const H = 500;
/** Room around the island's shape for its glow and shadow. */
const PAD = 26;

/**
 * The live notch: the real app in an iframe, pinned to the top of the window. Only the island's
 * own shape takes clicks (clip-path follows the shape it reports); while it's changing shape the
 * whole frame is shown so nothing gets cut mid-animation.
 */
export function NotchFrame() {
  const ref = useRef<HTMLIFrameElement>(null);
  const glow = useRef<HTMLDivElement>(null);
  const { ready, rect, touched, mode, entered } = useNotch();
  const [settled, setSettled] = useState(false);
  const [live] = useState(liveNotch);
  // On a phone the 760px-wide island is scaled down to fit the screen.
  const phone = live && !canDemo();
  const [fit, setFit] = useState(1);
  useEffect(() => {
    if (!phone) return;
    const f = () => setFit(Math.min(1, window.innerWidth / 700));
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, [phone]);
  // The hint only makes sense at the top of the page.
  const [atTop, setAtTop] = useState(true);
  useEffect(() => {
    const h = () => setAtTop(window.scrollY < 320);
    window.addEventListener("scroll", h, { passive: true });
    return () => window.removeEventListener("scroll", h);
  }, []);

  useEffect(() => attachFrame(ref.current), [live]);

  // The shape stops changing for a moment: clip to it again. While it changes, the clip covers
  // the old and the new shape together, so nothing is cut and the page around stays clickable.
  const prev = useRef<typeof rect>(null);
  const [span, setSpan] = useState<typeof rect>(null);
  useEffect(() => {
    const a = prev.current;
    setSpan(
      a && rect
        ? { x: Math.min(a.x, rect.x), y: Math.min(a.y, rect.y), w: Math.max(a.x + a.w, rect.x + rect.w) - Math.min(a.x, rect.x), h: Math.max(a.y + a.h, rect.y + rect.h) - Math.min(a.y, rect.y) }
        : rect,
    );
    prev.current = rect;
    setSettled(false);
    const t = setTimeout(() => setSettled(true), 260);
    return () => clearTimeout(t);
  }, [rect?.x, rect?.y, rect?.w, rect?.h]);

  // Clicking the page (outside the notch) closes it, like clicking another window on a PC.
  useEffect(() => {
    const h = () => useNotch.getState().mode === "expanded" && send({ type: "blur" });
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, []);

  // The glow behind the notch wakes up as the cursor comes near.
  useEffect(() => {
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const d = Math.hypot(e.clientX - window.innerWidth / 2, e.clientY - 16);
        glow.current?.style.setProperty("--near", String(Math.max(0, Math.min(1, 1 - d / 560))));
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  if (!live) return <StillNotch />;

  // padX/padY: room around the shape. While the closed pill is hovered it gets extra room (the
  // button tooltips drop below it and are wider than the pill), so they aren't cut off.
  const inset = (r: NonNullable<typeof rect>, padX: number, padTop = padX, padBottom = padX) =>
    `inset(${Math.max(0, r.y - padTop)}px ${Math.max(0, W - r.x - r.w - padX)}px ${Math.max(0, H - r.y - r.h - padBottom)}px ${Math.max(0, r.x - padX)}px)`;
  // Opening into the big panel: show the whole frame until it settles (it grows faster than it reports).
  const opening = mode === "expanded" && !settled;
  const hoveringPill = mode === "peek" && settled;
  const clip = !rect || opening ? "inset(0)" : hoveringPill ? inset(rect, 150, PAD, 110) : settled ? inset(rect, PAD) : inset(span ?? rect, PAD + 30);

  return (
    <>
      <div
        ref={glow}
        aria-hidden
        className="pointer-events-none fixed top-[-140px] left-1/2 z-40 h-[280px] w-[620px] -translate-x-1/2 rounded-full transition-opacity duration-500"
        style={{ background: "radial-gradient(closest-side, rgb(139 123 255 / 0.55), rgb(255 143 184 / 0.18) 55%, transparent)", opacity: ready ? "calc(0.25 + 0.75 * var(--near, 0))" : 0 }}
      />
      <iframe
        ref={ref}
        src="/demo.html"
        title="My Island, running live"
        className="fixed top-0 left-1/2 z-50 -translate-x-1/2 border-0"
        style={{ width: W, height: H, clipPath: clip, opacity: ready ? 1 : 0, transition: "opacity .7s var(--ease-out-soft)", colorScheme: "dark", background: "transparent", ...(phone ? { scale: fit, transformOrigin: "top center" } : null) }}
      />
      {/* Phones: text slides away under the notch instead of running behind it. */}
      {phone && <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-40 h-14 bg-gradient-to-b from-bg from-35% to-transparent" />}
      <AnimatePresence>
        {ready && entered && !touched && atTop && (
          <motion.div
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0, transition: { delay: 1.1, duration: 0.5 } }}
            exit={{ opacity: 0, x: 6, transition: { duration: 0.2 } }}
            className="pointer-events-none fixed top-[13px] left-[calc(50%+236px)] z-40 hidden items-center gap-2 min-[1180px]:flex"
          >
            <motion.span animate={{ x: [0, -5, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }} className="text-ink-3">
              <ArrowLeft size={15} />
            </motion.span>
            <span className="glass rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-ink-2">That's the real app. Hover it, then click.</span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/** Phones and tablets: a still pill, and a note that the live notch is on desktop. */
function StillNotch() {
  return (
    <>
      {/* Text slides away under the pill instead of running behind it. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-40 h-14 bg-gradient-to-b from-bg from-35% to-transparent" />
    <div className="pointer-events-none fixed top-0 left-1/2 z-50 -translate-x-1/2">
      <div className="flex h-9 w-[196px] items-center gap-2.5 rounded-b-[18px] bg-island pr-4 pl-2 shadow-[0_10px_30px_-8px_rgb(0_0_0/0.9)]">
        <span className="h-7 w-8">
          <PetSvg kind="cat" pose="idle" palette={paletteOf("cat", "ginger")} accessory="none" variant="head" still />
        </span>
        <span className="flex-1 text-center text-[12px] font-semibold text-ink/90">9:41</span>
        <span className="h-1.5 w-1.5 rounded-full bg-mint" />
      </div>
    </div>
    </>
  );
}

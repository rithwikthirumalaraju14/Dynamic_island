/**
 * The newest features, as chapters in the story. In each one the pet is the one doing it:
 * pegging your screenshots on the line, shrinking a photo, carrying a file to your phone.
 */
import { paletteOf } from "@app/pet/palettes";
import { PetSvg } from "@app/pet/PetSvg";
import { Check, Copy, FileText, FolderOpen, ImageIcon, Lock, RotateCcw, Send, Smartphone, Upload } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Cursor, Key, Win } from "../desktop";
import { gsap } from "../motion";
import { Serif, cx } from "../ui";
import { Chapter, moveAndClick } from "./Story";

type TL = gsap.core.Timeline;
type Q = (sel: string) => HTMLElement[];

const pal = paletteOf("cat", "");

/** The pet, in two moods we cross-fade between (no React state needed during the film). */
function Actor({ a = "work", b = "happy", className, style }: { a?: Parameters<typeof PetSvg>[0]["pose"]; b?: Parameters<typeof PetSvg>[0]["pose"]; className?: string; style?: React.CSSProperties }) {
  return (
    <div data-actor className={cx("pointer-events-none absolute h-[64px] w-[74px] will-change-transform", className)} style={style}>
      <div data-pose-a className="absolute inset-0">
        <PetSvg kind="cat" pose={a} palette={pal} accessory="none" />
      </div>
      <div data-pose-b className="absolute inset-0 opacity-0">
        <PetSvg kind="cat" pose={b} palette={pal} accessory="none" />
      </div>
    </div>
  );
}
const mood = (tl: TL, q: Q, which: "a" | "b", at?: string | number) => {
  tl.to(q("[data-pose-a]"), { opacity: which === "a" ? 1 : 0, duration: 0.15 }, at);
  tl.to(q("[data-pose-b]"), { opacity: which === "b" ? 1 : 0, duration: 0.15 }, "<");
};
/** A little hop where it stands. */
const hop = (tl: TL, el: HTMLElement, at?: string | number) => tl.to(el, { y: "-=16", duration: 0.16, ease: "power2.out", yoyo: true, repeat: 1 }, at);

/** A small black pill: the notch, inside the picture. */
function MiniNotch({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <div data-mini-notch className={cx("absolute top-0 left-1/2 z-10 flex h-[30px] w-[150px] -translate-x-1/2 items-center justify-center gap-2 rounded-b-[16px] bg-black px-3 shadow-[0_10px_30px_-8px_rgb(0_0_0/0.9)] ring-1 ring-white/[0.06]", className)}>
      {children ?? (
        <>
          <span className="h-[10px] w-[6px] rounded-full bg-white/90 shadow-[0_0_6px_white]" />
          <span className="h-[10px] w-[6px] rounded-full bg-white/90 shadow-[0_0_6px_white]" />
        </>
      )}
    </div>
  );
}


/** Centre of `el` in the canvas's own (unscaled) pixels. */
function relS(el: Element, canvas: Element) {
  const a = el.getBoundingClientRect();
  const b = canvas.getBoundingClientRect();
  const k = (canvas as HTMLElement).offsetWidth ? b.width / (canvas as HTMLElement).offsetWidth : 1;
  return { x: (a.left - b.left + a.width / 2) / k, y: (a.top - b.top + a.height / 2) / k };
}

/** The picture's own size: on a phone it's drawn at this size and scaled down to fit. */
const CW = 560;
const CH = 600;
const isDesktop = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches;

/**
 * Holds a chapter's picture. On a desktop it fills the stage; on a phone the same picture (and
 * the same film) is drawn at 560×600 and scaled to the screen's width, so nothing crowds.
 */
function Canvas({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(() => (isDesktop() ? 1 : 0.55));
  const desk = isDesktop();
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || isDesktop()) return;
    const fit = () => setK(Math.min(1, el.clientWidth / CW));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} data-mobile className={desk ? "absolute inset-0" : "relative overflow-hidden"} style={desk ? undefined : { height: CH * k }}>
      <div data-canvas className="absolute top-0 left-0" style={desk ? { width: "100%", height: "100%" } : { width: CW, height: CH, transform: `scale(${k})`, transformOrigin: "0 0" }}>
        {children}
      </div>
    </div>
  );
}

// ───────────────────────── hanging lines ─────────────────────────

const SHOTS = [
  { tone: "linear-gradient(135deg,#2a4b7c,#5ec3ff)", label: "Chart" },
  { tone: "linear-gradient(135deg,#3a2a5c,#b18cff)", label: "Design" },
  { tone: "linear-gradient(135deg,#1f4a3a,#3fe0b0)", label: "Map" },
  { tone: "linear-gradient(135deg,#5c3a1f,#ffb35e)", label: "Receipt" },
];
const NOTES = ["Meet at 6 pm, Café Lumen", "github.com/you/app", "#8B7CFF", "Flight PNR · K7QX2M"];
const SLOT = (i: number, n: number, w: number) => 70 + i * ((w - 140) / (n - 1));

export function LinesChapter() {
  return (
    <Chapter
      n="03"
      kicker="Hanging lines"
      color="#e8d3a8"
      length={2}
      guide="Take a screenshot and I'll hang it on a line under the notch. Drag it straight into any chat!"
      guidePose="happy"
      title={
        <>
          Screenshots on a line, <Serif>like a real one.</Serif>
        </>
      }
      body="Every screenshot pops out of the notch and gets pegged onto a cotton line. What you copy hangs on its own line below. Drag any of them into a chat or email, brush past and they swing. Ctrl+Alt+H, Ctrl+Alt+V, or Ctrl+Alt+L for both."
      mobile={(tl, q) => linesFilm(tl, q, q("[data-canvas]")[0], false)}
      build={(tl, q) => linesFilm(tl, q, q("[data-canvas]")[0], true)}
    >
      <Canvas>
      <div data-lines className="absolute inset-0">
        <MiniNotch />
        {/* the cords: drawn by the film (their sag follows the weight on them) */}
        <svg data-cords className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          <path data-guy fill="none" stroke="#d8c7a6" strokeOpacity={0.55} strokeWidth={1} />
          <path data-cord-shadow fill="none" stroke="black" strokeOpacity={0.35} strokeWidth={3} transform="translate(0 3)" style={{ filter: "blur(1.6px)" }} />
          <path data-cord fill="none" stroke="#d8c7a6" strokeWidth={2.4} strokeLinecap="round" />
          <path data-cord-twist fill="none" stroke="#f6ecd8" strokeOpacity={0.85} strokeWidth={1.1} strokeDasharray="2.4 2.2" />
          <path data-drop fill="none" stroke="#d8c7a6" strokeWidth={1.3} />
          <path data-cord2 fill="none" stroke="#aab6d6" strokeWidth={2.2} strokeLinecap="round" />
          <path data-cord2-twist fill="none" stroke="#e3e9fb" strokeOpacity={0.8} strokeWidth={1} strokeDasharray="2.4 2.2" />
        </svg>
        {SHOTS.map((s, i) => (
          <div key={i} data-shot={i} className="absolute top-0 left-0 opacity-0 will-change-transform" style={{ transformOrigin: "50% 0" }}>
            <Peg />
            <div className="rounded-[3px] p-[4px] pb-[9px] shadow-[0_14px_22px_-10px_rgb(0_0_0/0.8),0_2px_4px_rgb(0_0_0/0.4)]" style={{ background: "linear-gradient(180deg,#fbf8f2,#efe9dd)" }}>
              <div className="relative h-[64px] w-[92px] overflow-hidden rounded-[2px]" style={{ background: s.tone }}>
                <div className="absolute inset-x-2 top-2 h-1.5 rounded bg-white/40" />
                <div className="absolute inset-x-2 top-5 h-1.5 w-2/3 rounded bg-white/25" />
                <div className="absolute right-2 bottom-2 h-6 w-9 rounded bg-white/20" />
              </div>
            </div>
          </div>
        ))}
        {NOTES.map((t, i) => (
          <div key={t} data-note={i} className="absolute top-0 left-0 opacity-0 will-change-transform" style={{ transformOrigin: "50% 0" }}>
            <Peg />
            <div className={cx("w-[104px] rounded-[4px] px-2 pt-2.5 pb-3 text-[10.5px] leading-tight shadow-[0_12px_20px_-10px_rgb(0_0_0/0.8)]", i === 2 ? "text-white" : "text-[#3b3426]")} style={{ background: i === 2 ? "#8B7CFF" : i === 1 ? "#eef1ff" : "#fff6d6" }}>
              {t}
            </div>
          </div>
        ))}
        <Actor a="curious" b="happy" className="opacity-0" />
        <div data-flash-shot className="pointer-events-none absolute inset-0 rounded-[18px] bg-white opacity-0" />
        <div data-keys className="absolute bottom-0 left-0 flex flex-wrap items-center gap-2 opacity-0">
          <Key className="h-9 min-w-9 text-[12.5px]">Ctrl</Key>
          <Key className="h-9 min-w-9 text-[12.5px]">Alt</Key>
          <Key className="h-9 min-w-9 text-[12.5px]">L</Key>
          <span className="ml-1 text-[13px] text-ink-3">both lines · H screenshots · V copied</span>
        </div>
        <Win data-chat title="Priya · WhatsApp" icon={<span className="h-3 w-3 rounded-full bg-[#25d366]" />} className="right-0 bottom-[14%] w-[250px] opacity-0" tone="#111b21">
          <div className="flex min-h-[110px] flex-col items-end gap-2 p-3">
            <div className="rounded-lg bg-[#202c33] px-2.5 py-1.5 text-[11.5px] text-ink-2">Send me the chart?</div>
            <div data-sent className="rounded-lg bg-[#005c4b] p-1 opacity-0">
              <div className="h-[46px] w-[70px] rounded" style={{ background: SHOTS[0].tone }} />
            </div>
          </div>
        </Win>
        <Cursor data-cursor className="opacity-0" />
      </div>
      </Canvas>
    </Chapter>
  );
}

/** A wooden clothes peg. */
function Peg() {
  return (
    <svg width="10" height="22" viewBox="0 0 10 22" className="absolute -top-[12px] left-1/2 z-10 -translate-x-1/2" style={{ filter: "drop-shadow(0 1.5px 1.2px rgb(0 0 0 / 0.55))" }}>
      <defs>
        <linearGradient id="site-peg" x1="0" x2="1">
          <stop offset="0" stopColor="#a06c43" />
          <stop offset="0.45" stopColor="#e6c296" />
          <stop offset="1" stopColor="#9a653d" />
        </linearGradient>
      </defs>
      <path d="M0.6 0.8 Q0.4 0 1.4 0 H4.6 V20.2 Q4.6 21.4 3.4 21.6 L1.8 21.6 Q0.9 21.4 1 20.4 Z" fill="url(#site-peg)" />
      <path d="M5.4 0 H8.6 Q9.6 0 9.4 0.8 L9 20.4 Q9.1 21.4 8.2 21.6 L6.6 21.6 Q5.4 21.4 5.4 20.2 Z" fill="url(#site-peg)" />
      <rect x="-0.2" y="8.2" width="10.4" height="3.2" rx="1.6" fill="#c8ccd3" stroke="#6f747d" strokeWidth="0.6" />
    </svg>
  );
}

function linesFilm(tl: TL, q: Q, stage: HTMLElement, desktop: boolean) {
  const W = () => stage.clientWidth;
  const top = 96; // the first cord's height at its ends
  const top2 = 270;
  // How far each peg has dropped (weight + bounce), driven by the timeline, drawn on every update.
  const dip = { a: [0, 0, 0, 0], b: [0, 0, 0, 0], drop: 0, len: 0, len2: 0 };
  const cord = (y: number, d: number[], n: number) => {
    const w = W();
    const pts: [number, number][] = [[24, y]];
    for (let i = 0; i < n; i++) pts.push([SLOT(i, n, w), y + 14 + d[i]]);
    pts.push([w - 24, y]);
    let s = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      s += ` Q${(x0 + x1) / 2} ${Math.max(y0, y1) + 4} ${x1} ${y1}`;
    }
    return s;
  };
  const draw = () => {
    const w = W();
    const a = cord(top, dip.a, 4);
    q("[data-cord], [data-cord-shadow], [data-cord-twist]").forEach((p) => {
      p.setAttribute("d", a);
      p.style.strokeDasharray = p.hasAttribute("data-cord-twist") ? "2.4 2.2" : "";
      p.style.clipPath = `inset(0 ${(1 - dip.len) * 50}% 0 ${(1 - dip.len) * 50}%)`;
    });
    q("[data-guy]")[0]?.setAttribute("d", `M${w / 2 - 60} 26 Q${w / 4} ${top / 2 + 8} 24 ${top} M${w / 2 + 60} 26 Q${(3 * w) / 4} ${top / 2 + 8} ${w - 24} ${top}`);
    q("[data-guy]")[0]?.style.setProperty("opacity", String(dip.len));
    const b = cord(top2, dip.b, 4);
    q("[data-cord2], [data-cord2-twist]").forEach((p) => {
      p.setAttribute("d", b);
      p.style.clipPath = `inset(0 ${(1 - dip.len2) * 50}% 0 ${(1 - dip.len2) * 50}%)`;
    });
    q("[data-drop]")[0]?.setAttribute("d", dip.len2 > 0 ? `M24 ${top} L24 ${top + (top2 - top) * dip.len2} M${w - 24} ${top} L${w - 24} ${top + (top2 - top) * dip.len2}` : "");
    // the things hang from their pegs
    SHOTS.forEach((_, i) => gsap.set(q(`[data-shot="${i}"]`), { x: SLOT(i, 4, w) - 50, y: top + 14 + dip.a[i] }));
    NOTES.forEach((_, i) => gsap.set(q(`[data-note="${i}"]`), { x: SLOT(i, 4, w) - 52, y: top2 + 14 + dip.b[i] }));
  };
  const weigh = (key: "a" | "b", i: number, at?: string | number) => {
    // drops under the weight, bounces once, settles
    const o = { v: 0 };
    tl.to(o, {
      v: 1,
      duration: 0.7,
      ease: "none",
      onUpdate: () => {
        const t = o.v;
        dip[key][i] = 9 * (1 - Math.exp(-6 * t) * Math.cos(12 * t));
        if (i > 0) dip[key][i - 1] = Math.max(dip[key][i - 1], 3 * t);
        draw();
      },
    }, at);
  };
  tl.call(draw);
  const [actor] = q("[data-actor]");
  const [cursor] = q("[data-cursor]");
  // 1 · the line rolls out from the notch
  tl.to(dip, { len: 1, duration: 0.6, ease: "power2.out", onUpdate: draw });
  // 2 · a screenshot: the screen flashes, it pops out big under the notch and glides onto peg 1
  tl.fromTo(q("[data-flash-shot]"), { opacity: 0 }, { opacity: 0.5, duration: 0.08, yoyo: true, repeat: 1 });
  const s0 = q('[data-shot="0"]');
  tl.fromTo(s0, { opacity: 0, scale: 1.8, x: () => W() / 2 - 50, y: 60 }, { opacity: 1, duration: 0.2 });
  tl.to(s0, { scale: 1, x: () => SLOT(0, 4, W()) - 50, y: top + 14, duration: 0.6, ease: "power2.inOut" });
  weigh("a", 0, "<0.45");
  // 3 · the pet comes out of the notch and pegs the rest, running along the line
  tl.set(actor, { x: () => W() / 2 - 37, y: 0, scale: 0.4, opacity: 0 });
  tl.to(actor, { opacity: 1, scale: 1, y: 30, duration: 0.35, ease: "back.out(2)" });
  for (const i of [1, 2, 3]) {
    const shot = q(`[data-shot="${i}"]`);
    tl.set(shot, { opacity: 1, scale: 0.7, x: () => W() / 2 - 50, y: 40, rotate: -8 });
    tl.to(actor, { x: () => SLOT(i, 4, W()) - 37, y: top - 48, duration: 0.45, ease: "power1.inOut" });
    tl.to(shot, { scale: 1, rotate: 0, x: () => SLOT(i, 4, W()) - 50, y: top + 14, duration: 0.45, ease: "power1.inOut" }, "<");
    hop(tl, actor);
    weigh("a", i, "<");
  }
  mood(tl, q, "b");
  // 4 · the cursor brushes past: they swing
  if (desktop) {
    tl.set(cursor, { x: 0, y: top + 60, opacity: 1 });
    tl.to(cursor, { x: () => W() - 40, duration: 0.9, ease: "power1.inOut" });
    SHOTS.forEach((_, i) => tl.fromTo(q(`[data-shot="${i}"]`), { rotate: 0 }, { keyframes: [{ rotate: 9 }, { rotate: -6 }, { rotate: 3 }, { rotate: 0 }], duration: 0.9, ease: "sine.inOut" }, `<${0.12 + i * 0.05}`));
  } else {
    SHOTS.forEach((_, i) => tl.fromTo(q(`[data-shot="${i}"]`), { rotate: 0 }, { keyframes: [{ rotate: 7 }, { rotate: -5 }, { rotate: 0 }], duration: 0.8 }, i ? "<0.1" : undefined));
  }
  // 5 · the copied line hangs below, tied to the first one's hooks
  tl.to(dip, { len2: 1, duration: 0.55, ease: "power2.out", onUpdate: draw });
  NOTES.forEach((_, i) => {
    tl.fromTo(q(`[data-note="${i}"]`), { opacity: 0, rotate: 6 }, { opacity: 1, rotate: 0, duration: 0.3 }, i ? "<0.12" : undefined);
    weigh("b", i, "<");
  });
  tl.to(q("[data-keys]"), { opacity: 1, y: 0, duration: 0.4 });
  // 6 · drag a screenshot into a chat
  if (desktop) {
    tl.to(q("[data-chat]"), { opacity: 1, x: 0, duration: 0.4 });
    moveAndClick(tl, cursor, stage, s0[0]);
    tl.to(s0, { x: () => relS(q("[data-sent]")[0], stage).x - 50, y: () => relS(q("[data-sent]")[0], stage).y - 40, scale: 0.7, rotate: 4, duration: 0.7, ease: "power1.inOut" });
    tl.to(cursor, { x: () => relS(q("[data-sent]")[0], stage).x, y: () => relS(q("[data-sent]")[0], stage).y, duration: 0.7, ease: "power1.inOut" }, "<");
    tl.to(s0, { opacity: 0, duration: 0.15 });
    tl.to(q("[data-sent]"), { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(2)" }, "<");
    tl.to(cursor, { opacity: 0, duration: 0.2 });
    hop(tl, actor);
  }
}

// ───────────────────────── tools · files ─────────────────────────

export function FilesChapter() {
  return (
    <Chapter
      n="05"
      kicker="Tools"
      color="#8b7cff"
      length={1.9}
      guide="Drop a photo or a PDF on me and pick what to do. I shrink, convert and merge them, right here on your PC."
      guidePose="work"
      title={
        <>
          Shrink, convert, merge. <Serif>Nothing uploaded.</Serif>
        </>
      }
      body="Drop pictures, PDFs, Word files or videos on the notch. They wait in a tray, each with the jobs that fit it: shrink, convert, merge, split, sign with a password. A live bar shows how far along it is, even after you close the notch, and you get the sizes before and after with Undo."
      mobile={(tl, q) => filesFilm(tl, q, q("[data-canvas]")[0], false)}
      build={(tl, q) => filesFilm(tl, q, q("[data-canvas]")[0], true)}
    >
      <Canvas>
      <Win data-explorer title="Pictures · File Explorer" icon={<ImageIcon size={13} className="text-[#5ec3ff]" />} className="top-[6%] left-0 w-[min(300px,60%)]" tone="#1c1c22">
        <div className="grid grid-cols-2 gap-2 p-3">
          {["holiday.jpg", "beach.png"].map((f, i) => (
            <div key={f} data-pic={i} className="flex flex-col gap-1.5 rounded-[10px] p-2">
              <div className="h-[54px] rounded-md" style={{ background: i ? "linear-gradient(135deg,#1f4a3a,#3fe0b0)" : "linear-gradient(135deg,#2a4b7c,#5ec3ff)" }} />
              <span className="truncate text-[11.5px] text-ink">{f}</span>
              <span className="text-[10.5px] text-ink-3">{i ? "3.1 MB" : "4.8 MB"}</span>
            </div>
          ))}
        </div>
      </Win>
      <div data-tools className="absolute top-[18%] right-0 w-[min(400px,80%)] rounded-[22px] bg-[#0b0b10] p-3.5 shadow-[0_40px_90px_-30px_rgb(0_0_0/0.95),0_0_0_1px_rgb(255_255_255/0.08)]">
        <div className="mb-3 flex justify-center">
          <div className="flex gap-0.5 rounded-full bg-white/[0.05] p-0.5 text-[11px] font-medium ring-1 ring-white/[0.05]">
            <span className="rounded-full bg-white/12 px-3 py-1 text-ink">Files</span>
            <span className="px-3 py-1 text-ink-3">Phone</span>
          </div>
        </div>
        <div data-drop className="grid h-[76px] place-items-center rounded-2xl border-2 border-dashed border-white/10 text-[12px] text-ink-3">
          <span className="flex items-center gap-2">
            <Upload size={15} className="text-[var(--color-violet)]" /> Drop files here
          </span>
        </div>
        <div data-tile className="absolute top-[54px] left-3.5 flex items-center gap-2.5 opacity-0">
          <div className="h-[50px] w-[66px] rounded-lg ring-1 ring-white/10" style={{ background: "linear-gradient(135deg,#2a4b7c,#5ec3ff)" }} />
          <div className="text-[11.5px]">
            <div className="text-ink">holiday.jpg</div>
            <div className="text-ink-3">4.8 MB</div>
          </div>
        </div>
        <div data-cards className="mt-3 grid grid-cols-2 gap-2 opacity-0">
          <div className="rounded-xl bg-white/[0.04] p-2.5 ring-1 ring-white/[0.06]">
            <div className="text-[12px] font-semibold text-ink">Shrink</div>
            <div className="mb-2 text-[10px] text-ink-3">Smaller to send or upload</div>
            <div className="flex gap-1">
              <span data-balanced className="rounded-full bg-ink px-2 py-0.5 text-[10.5px] font-semibold text-black">Balanced</span>
              <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10.5px] text-ink-2">Smallest</span>
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.04] p-2.5 ring-1 ring-white/[0.06]">
            <div className="text-[12px] font-semibold text-ink">Convert</div>
            <div className="mb-2 text-[10px] text-ink-3">JPG, PNG, WEBP, PDF</div>
            <div className="flex gap-1">
              <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10.5px] text-ink-2">PNG</span>
              <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10.5px] text-ink-2">PDF</span>
            </div>
          </div>
        </div>
        <div data-job className="mt-3 flex items-center gap-3 rounded-2xl bg-[#8b7cff]/[0.12] p-3 opacity-0 ring-1 ring-[#8b7cff]/30">
          <div className="relative h-[40px] w-[46px] shrink-0">
            <PetSvg kind="cat" pose="work" palette={pal} accessory="none" variant="head" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex justify-between text-[12px]">
              <span className="font-semibold text-ink">Shrink holiday.jpg</span>
              <span data-pct className="font-semibold text-[#b9b0ff] tabular-nums">0%</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div data-bar className="h-full w-0 rounded-full bg-[#8b7cff]" />
            </div>
          </div>
        </div>
        <div data-done className="mt-3 flex items-center gap-3 rounded-2xl bg-[#3fe0b0]/[0.1] p-3 opacity-0 ring-1 ring-[#3fe0b0]/30">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-[#3fe0b0] text-black">
            <Check size={16} strokeWidth={3} />
          </span>
          <div className="min-w-0 flex-1 text-[12px]">
            <div className="font-semibold text-ink">
              4.8 MB → 1.3 MB <span className="ml-1 rounded-full bg-[#3fe0b0]/20 px-1.5 text-[10.5px] text-[#3fe0b0]">−72%</span>
            </div>
            <div className="text-ink-3">holiday-small.jpg, next to the original</div>
          </div>
          <span className="flex gap-1 text-ink-2">
            <FolderOpen size={14} />
            <RotateCcw size={14} />
          </span>
        </div>
      </div>
      {/* the notch, carrying on when the panel is closed */}
      <div data-pill className="absolute top-[4%] right-[8%] flex h-[34px] w-[250px] items-center gap-2 rounded-b-[18px] bg-black px-3 opacity-0 shadow-[0_10px_30px_-8px_rgb(0_0_0/0.9)] ring-1 ring-white/[0.06]">
        <span className="h-5 w-6">
          <PetSvg kind="cat" pose="work" palette={pal} accessory="none" variant="head" />
        </span>
        <span className="flex-1">
          <span className="block h-[3px] overflow-hidden rounded-full bg-white/10">
            <span data-pill-bar className="block h-full w-0 rounded-full bg-[#8b7cff]" />
          </span>
        </span>
        <span data-pill-pct className="text-[10.5px] font-semibold text-ink-3 tabular-nums">0%</span>
      </div>
      <div data-ghost className="pointer-events-none absolute top-0 left-0 z-30 h-[44px] w-[60px] rounded-lg opacity-0 shadow-[0_20px_40px_-10px_rgb(0_0_0/0.9)] ring-2 ring-white/40" style={{ background: "linear-gradient(135deg,#2a4b7c,#5ec3ff)" }} />
      <Cursor data-cursor className="opacity-0" />
      </Canvas>
    </Chapter>
  );
}

function filesFilm(tl: TL, q: Q, stage: HTMLElement, desktop: boolean) {
  const [cursor] = q("[data-cursor]");
  const [ghost] = q("[data-ghost]");
  const [pic] = q('[data-pic="0"]');
  const [drop] = q("[data-drop]");
  const count = (sel: string, from: number, to: number, dur: number, at?: string | number) => {
    const o = { v: from };
    tl.to(o, { v: to, duration: dur, ease: "none", onUpdate: () => q(sel).forEach((e) => (e.textContent = `${Math.round(o.v)}%`)) }, at);
  };
  tl.from(q("[data-explorer]"), { x: -60, opacity: 0, duration: 0.5 });
  tl.from(q("[data-tools]"), { x: 60, opacity: 0, duration: 0.5 }, "<0.1");
  // 1 · drag the photo into the tray
  tl.set(cursor, { x: () => stage.clientWidth * 0.2, y: () => stage.clientHeight * 0.9, opacity: desktop ? 1 : 0 });
  tl.to(cursor, { x: () => relS(pic, stage).x, y: () => relS(pic, stage).y, duration: 0.45 });
  tl.set(ghost, { x: () => relS(pic, stage).x - 30, y: () => relS(pic, stage).y - 22, opacity: 0.95, rotate: -4 });
  tl.to([ghost], { x: () => relS(drop, stage).x - 30, y: () => relS(drop, stage).y - 22, rotate: 3, duration: 0.8, ease: "power1.inOut" });
  tl.to(cursor, { x: () => relS(drop, stage).x + 6, y: () => relS(drop, stage).y + 6, duration: 0.8, ease: "power1.inOut" }, "<");
  tl.to(drop, { borderColor: "rgba(139,124,255,0.8)", backgroundColor: "rgba(139,124,255,0.1)", duration: 0.2 }, "-=0.3");
  tl.to(ghost, { opacity: 0, scale: 0.6, duration: 0.2 });
  tl.to(drop, { opacity: 0, duration: 0.2 }, "<");
  tl.to(q("[data-tile]"), { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(2)" }, "<");
  tl.to(q("[data-cards]"), { opacity: 1, y: 0, duration: 0.35 });
  // 2 · Shrink · Balanced
  if (desktop) moveAndClick(tl, cursor, stage, q("[data-balanced]")[0]);
  tl.to(q("[data-cards]"), { opacity: 0, height: 0, marginTop: 0, duration: 0.3 });
  tl.to(q("[data-job]"), { opacity: 1, duration: 0.25 });
  tl.to(q("[data-bar]"), { width: "38%", duration: 0.8, ease: "none" });
  count("[data-pct]", 0, 38, 0.8, "<");
  // 3 · close the panel: it carries on in the notch
  tl.to(cursor, { opacity: 0, duration: 0.15 });
  tl.to(q("[data-tools]"), { scale: 0.3, opacity: 0, y: -140, transformOrigin: "70% 0", duration: 0.45, ease: "power2.in" });
  tl.to(q("[data-pill]"), { opacity: 1, duration: 0.2 });
  tl.set(q("[data-pill-bar]"), { width: "38%" });
  tl.to(q("[data-pill-bar]"), { width: "100%", duration: 1.1, ease: "none" });
  count("[data-pill-pct]", 38, 100, 1.1, "<");
  tl.call(() => void 0);
  // 4 · done: the panel comes back with the result
  tl.to(q("[data-pill]"), { opacity: 0, duration: 0.2 });
  tl.to(q("[data-tools]"), { scale: 1, opacity: 1, y: 0, duration: 0.45, ease: "power2.out" });
  tl.set(q("[data-job]"), { opacity: 0, height: 0, marginTop: 0, padding: 0 });
  tl.to(q("[data-done]"), { opacity: 1, scale: 1, duration: 0.35, ease: "back.out(2)" });
}

// ───────────────────────── phone ⇄ PC ─────────────────────────

/** A QR-looking pattern (decorative). */
function FakeQr() {
  const cells: ReactNode[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < 21; y++)
    for (let x = 0; x < 21; x++) {
      const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
      if (finder) continue;
      if (rnd() > 0.52) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} />);
    }
  const Finder = ({ x, y }: { x: number; y: number }) => (
    <g>
      <rect x={x} y={y} width={7} height={7} />
      <rect x={x + 1} y={y + 1} width={5} height={5} fill="white" />
      <rect x={x + 2} y={y + 2} width={3} height={3} />
    </g>
  );
  return (
    <svg viewBox="-1 -1 23 23" className="h-full w-full" fill="black" shapeRendering="crispEdges">
      <rect x={-1} y={-1} width={23} height={23} fill="white" />
      {cells}
      <Finder x={0} y={0} />
      <Finder x={14} y={0} />
      <Finder x={0} y={14} />
    </svg>
  );
}

export function PhoneChapter() {
  return (
    <Chapter
      n="06"
      kicker="Phone ⇄ PC"
      color="#3fe0b0"
      length={2}
      guide="Scan the code with your phone. I carry files and messages across your Wi-Fi, locked so only you can open them."
      guidePose="excited"
      title={
        <>
          Your phone, one scan away. <Serif>No cables, no cloud.</Serif>
        </>
      }
      body="Scan the QR code on the notch and your phone opens a page that talks to your PC over your own Wi-Fi. Download files, send photos back, or send a message, a link or a password to your phone. You allow each phone first, everything is end-to-end encrypted, and both sides show live progress."
      mobile={(tl, q) => phoneFilm(tl, q, q("[data-canvas]")[0], false)}
      build={(tl, q) => phoneFilm(tl, q, q("[data-canvas]")[0], true)}
    >
      <Canvas>
      {/* the PC side: Tools → Phone */}
      <div data-pc className="absolute top-[6%] left-0 w-[min(330px,62%)] rounded-[22px] bg-[#0b0b10] p-3.5 shadow-[0_40px_90px_-30px_rgb(0_0_0/0.95),0_0_0_1px_rgb(255_255_255/0.08)]">
        <div className="flex gap-3">
          <div className="relative h-[108px] w-[108px] shrink-0 overflow-hidden rounded-xl bg-white p-1.5">
            <FakeQr />
            <div data-scan className="absolute inset-x-0 top-0 h-[3px] bg-[#3fe0b0] opacity-0 shadow-[0_0_12px_#3fe0b0]" />
          </div>
          <div className="min-w-0 flex-1 text-[11.5px]">
            <div className="flex items-center gap-1.5 font-medium text-ink-2">
              <span data-dot className="h-2 w-2 rounded-full bg-[#ffc24a]" />
              <span data-status>Waiting for your phone…</span>
            </div>
            <div className="mt-2 leading-snug text-ink-3">
              Same Wi-Fi only. <span className="text-[#3fe0b0]">End-to-end encrypted.</span>
            </div>
          </div>
        </div>
        <div data-ask className="mt-3 flex items-center gap-2 rounded-2xl bg-[#8b7cff]/[0.14] p-2.5 opacity-0 ring-1 ring-[#8b7cff]/35">
          <Smartphone size={15} className="text-[#b9b0ff]" />
          <span className="flex-1 text-[11.5px] font-semibold text-ink">Pixel 8 wants to connect</span>
          <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10.5px] text-ink-2">Deny</span>
          <span data-allow className="rounded-full bg-ink px-2.5 py-0.5 text-[10.5px] font-semibold text-black">Allow</span>
        </div>
        <div data-pc-row className="mt-3 rounded-2xl bg-[#3fe0b0]/[0.08] p-2.5 opacity-0 ring-1 ring-[#3fe0b0]/25">
          <div className="flex justify-between text-[11.5px]">
            <span className="font-semibold text-ink">
              To your phone <span className="font-normal text-ink-3">Trip photos.zip</span>
            </span>
            <span data-pc-pct className="font-semibold text-[#3fe0b0] tabular-nums">0%</span>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
            <div data-pc-bar className="h-full w-0 rounded-full bg-[#3fe0b0]" />
          </div>
        </div>
        <div data-type className="mt-3 flex items-center gap-2 rounded-xl bg-white/[0.04] p-1.5 pl-2.5 opacity-0 ring-1 ring-white/[0.06]">
          <span data-typed className="min-w-0 flex-1 truncate text-[11.5px] text-ink" />
          <span data-send className="flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[10.5px] font-semibold text-black">
            <Send size={10} /> Send
          </span>
        </div>
        <div data-got className="mt-3 flex items-center gap-2 rounded-xl px-1 text-[11px] text-ink-2 opacity-0">
          <span className="h-6 w-8 rounded" style={{ background: "linear-gradient(135deg,#5c3a1f,#ffb35e)" }} />
          Got <span className="text-ink">IMG_2041.jpg</span> · in Downloads
        </div>
      </div>
      {/* the phone */}
      <div data-phone className="absolute top-[2%] right-[2%] h-[440px] w-[214px] rounded-[34px] bg-[#0b0b10] p-2.5 shadow-[0_40px_90px_-30px_rgb(0_0_0/0.95),0_0_0_6px_#1c1c24,0_0_0_7px_rgb(255_255_255/0.1)]">
        <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-white/10" />
        <div className="px-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold text-ink">My Island</span>
            <span className="flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[9.5px] text-ink-2">
              <span data-ph-dot className="h-1.5 w-1.5 rounded-full bg-[#ffc24a]" />
              <span data-ph-status>Waiting</span>
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1 text-[9.5px] text-[#3fe0b0]">
            <Lock size={9} /> End-to-end encrypted
          </div>
          <div data-ph-msg className="mt-3 flex items-start gap-2 rounded-xl bg-white/[0.05] p-2 opacity-0 ring-1 ring-white/[0.06]">
            <span className="flex-1 text-[10.5px] leading-snug whitespace-pre-line text-ink">{"Wi-Fi: Home-5G\npassword: sunflower-42"}</span>
            <span className="flex items-center gap-0.5 rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] text-ink">
              <Copy size={8} /> Copy
            </span>
          </div>
          <div className="mt-3 text-[9px] font-semibold tracking-wide text-ink-4 uppercase">From your PC</div>
          <div data-ph-row className="relative mt-1.5 flex items-center gap-2 overflow-hidden rounded-xl bg-white/[0.05] p-2 opacity-40 ring-1 ring-white/[0.06]">
            <span data-ph-fill className="absolute inset-y-0 left-0 w-0 bg-[#8b7cff]/25" />
            <FileText size={13} className="relative text-[#b9b0ff]" />
            <span className="relative flex-1 truncate text-[10.5px] text-ink">Trip photos.zip</span>
            <span data-ph-pct className="relative text-[9.5px] text-ink-3 tabular-nums">48 MB</span>
          </div>
          <div className="mt-3 text-[9px] font-semibold tracking-wide text-ink-4 uppercase">Send to your PC</div>
          <div className="mt-1.5 rounded-xl bg-white py-2 text-center text-[10.5px] font-semibold text-black">Choose photos or files</div>
          <div data-ph-photo className="mx-auto mt-2 h-[46px] w-[64px] rounded-md opacity-0" style={{ background: "linear-gradient(135deg,#5c3a1f,#ffb35e)" }} />
          <div className="mt-3 text-center">
            <span className="rounded-full bg-white/[0.07] px-3 py-1 text-[10px] text-ink-2">Disconnect</span>
          </div>
        </div>
        <div data-ph-scan className="pointer-events-none absolute inset-0 grid place-items-center rounded-[34px] bg-black/85">
          <div className="relative h-[120px] w-[120px] rounded-xl border-2 border-[#3fe0b0]/80">
            <div data-ph-beam className="absolute inset-x-1 top-1 h-[2px] bg-[#3fe0b0] shadow-[0_0_10px_#3fe0b0]" />
          </div>
          <span className="absolute bottom-16 text-[10.5px] text-ink-2">Point at the QR code</span>
        </div>
      </div>
      {/* the pet, carrying a parcel across */}
      <Actor a="excited" b="happy" className="opacity-0" />
      <div data-parcel className="pointer-events-none absolute top-0 left-0 grid h-7 w-7 place-items-center rounded-md bg-[#8b7cff] text-white opacity-0 shadow-[0_10px_20px_-6px_rgb(0_0_0/0.8)]">
        <FileText size={14} />
      </div>
      <Cursor data-cursor className="opacity-0" />
      </Canvas>
    </Chapter>
  );
}

function phoneFilm(tl: TL, q: Q, stage: HTMLElement, desktop: boolean) {
  const [cursor] = q("[data-cursor]");
  const [actor] = q("[data-actor]");
  const [parcel] = q("[data-parcel]");
  const pct = (sel: string, from: number, to: number, dur: number, at?: string | number, suffix = "%") => {
    const o = { v: from };
    tl.to(o, { v: to, duration: dur, ease: "none", onUpdate: () => q(sel).forEach((e) => (e.textContent = `${Math.round(o.v)}${suffix}`)) }, at);
  };
  const text = (sel: string, s: string) => tl.call(() => q(sel).forEach((e) => (e.textContent = s)));
  tl.from(q("[data-pc]"), { x: -60, opacity: 0, duration: 0.5 });
  tl.from(q("[data-phone]"), { x: 80, opacity: 0, rotate: 6, duration: 0.6 }, "<0.1");
  // 1 · the phone scans the code
  tl.fromTo(q("[data-ph-beam]"), { y: 0 }, { y: 110, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: 1 });
  tl.fromTo(q("[data-scan]"), { opacity: 0.9, y: 0 }, { y: 100, opacity: 0.9, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: 1 }, "<");
  tl.to(q("[data-scan]"), { opacity: 0, duration: 0.1 });
  tl.to(q("[data-ph-scan]"), { opacity: 0, duration: 0.3 });
  // 2 · "Allow this phone?" on the PC
  tl.to(q("[data-ask]"), { opacity: 1, y: 0, duration: 0.3 });
  if (desktop) {
    tl.set(cursor, { x: () => stage.clientWidth * 0.1, y: () => stage.clientHeight * 0.8, opacity: 1 });
    moveAndClick(tl, cursor, stage, q("[data-allow]")[0]);
    tl.to(cursor, { opacity: 0, duration: 0.2 });
  }
  tl.to(q("[data-ask]"), { opacity: 0, height: 0, marginTop: 0, padding: 0, duration: 0.3 });
  text("[data-status]", "Your phone is connected");
  text("[data-ph-status]", "Connected");
  tl.to(q("[data-dot], [data-ph-dot]"), { backgroundColor: "#3fe0b0", duration: 0.2 }, "<");
  tl.to(q("[data-ph-row]"), { opacity: 1, duration: 0.2 }, "<");
  // 3 · the pet carries the file across while both sides fill up
  const from = () => relS(q("[data-pc-row]")[0] ?? q("[data-pc]")[0], stage);
  const to = () => relS(q("[data-ph-row]")[0], stage);
  tl.to(q("[data-pc-row]"), { opacity: 1, duration: 0.25 });
  tl.set(actor, { x: () => from().x - 37, y: () => from().y - 90, opacity: 0, scale: 0.6 });
  tl.set(parcel, { x: () => from().x - 4, y: () => from().y - 44 });
  tl.to(actor, { opacity: 1, scale: 1, duration: 0.25, ease: "back.out(2)" });
  tl.to(parcel, { opacity: 1, duration: 0.15 }, "<");
  tl.addLabel("carry");
  tl.to(actor, { x: () => to().x - 37, duration: 1.4, ease: "power1.inOut" }, "carry");
  tl.to(actor, { y: () => Math.min(from().y, to().y) - 150, duration: 0.7, ease: "power2.out", yoyo: true, repeat: 1 }, "carry");
  tl.to(parcel, { x: () => to().x - 4, duration: 1.4, ease: "power1.inOut" }, "carry");
  tl.to(parcel, { y: () => Math.min(from().y, to().y) - 104, duration: 0.7, ease: "power2.out", yoyo: true, repeat: 1 }, "carry");
  tl.to(q("[data-pc-bar]"), { width: "100%", duration: 1.4, ease: "none" }, "carry");
  pct("[data-pc-pct]", 0, 100, 1.4, "carry");
  tl.to(q("[data-ph-fill]"), { width: "100%", duration: 1.4, ease: "none" }, "carry");
  pct("[data-ph-pct]", 0, 100, 1.4, "carry");
  tl.to(parcel, { opacity: 0, scale: 0.4, duration: 0.2 });
  text("[data-ph-pct]", "Saved ✓");
  tl.to(q("[data-ph-pct]"), { color: "#3fe0b0", duration: 0.1 }, "<");
  mood(tl, q, "b", "<");
  // it climbs up onto the phone, out of the way of what arrives next
  tl.to(actor, { y: () => relS(q("[data-phone]")[0], stage).y - q("[data-phone]")[0].offsetHeight / 2 - 58, x: () => relS(q("[data-phone]")[0], stage).x - 37, duration: 0.45, ease: "back.out(1.6)" });
  // 4 · a message: typed on the PC, it lands on the phone with a Copy button
  tl.to(q("[data-type]"), { opacity: 1, duration: 0.25 });
  const msg = "Wi-Fi: Home-5G password: sunflower-42";
  const o = { n: 0 };
  tl.to(o, { n: msg.length, duration: 0.9, ease: "none", onUpdate: () => q("[data-typed]").forEach((e) => (e.textContent = msg.slice(0, Math.round(o.n)))) });
  if (desktop) {
    tl.set(cursor, { opacity: 1 });
    moveAndClick(tl, cursor, stage, q("[data-send]")[0]);
    tl.to(cursor, { opacity: 0, duration: 0.2 });
  }
  tl.to(q("[data-ph-msg]"), { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: "back.out(2)" });
  hop(tl, actor, "<");
  // 5 · and a photo back from the phone
  tl.to(q("[data-ph-photo]"), { opacity: 1, duration: 0.25 });
  tl.to(q("[data-ph-photo]"), { x: () => relS(q("[data-got]")[0], stage).x - relS(q("[data-ph-photo]")[0], stage).x, y: () => relS(q("[data-got]")[0], stage).y - relS(q("[data-ph-photo]")[0], stage).y, scale: 0.4, opacity: 0, duration: 0.8, ease: "power1.inOut" });
  tl.to(q("[data-got]"), { opacity: 1, duration: 0.25 });
}

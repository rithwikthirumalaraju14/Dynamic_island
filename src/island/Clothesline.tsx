/**
 * The Clothesline under the closed island: a long string hung from the notch's corners with your
 * screenshots pegged to it, newest first. A screenshot you just took appears big under the notch
 * and glides onto its peg. Scroll the line (or use the arrows) for older ones; "See all" opens
 * them in the Clipboard tab. Drag one straight into a chat or an email, or hover it to copy its
 * text, shrink it, open it or take it down. The pet sits at the end of the line.
 */
import { AnimatePresence, motion, type Transition } from "motion/react";
import { ChevronLeft, ChevronRight, ExternalLink, Minimize2, ScanText, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/bridge";
import { fileDragProps } from "../lib/fileDrag";
import { startJob } from "../modules/workshop";
import { PetSvg } from "../pet/PetSvg";
import { bigLines, closeLine, lineSlots, lineWidth, scrollLine, setLineHovered, unhang, useLine, useLinePictures, type LineItem } from "../state/clothesline";
import { useIsland } from "../state/island";
import { paletteOf, usePet, type Pose } from "../state/pet";
import { useSettings } from "../state/settings";
import { FAN_ACTIONS, useWorkshop, type ActionId } from "../state/workshop";
import { ClipThumb } from "../ui/ClipThumb";
import { useRope, type RopeSim } from "./rope";

/** Where the line hangs and how: under the top notch (a long garland from its corners), or on
 *  the side deck (stretched inward from the tab to a little nail). Page px. */
export interface LineGeo {
  W: number;
  H: number;
  slots: number;
  slotX: number[];
  sagY: (x: number) => number;
  path: (pillW: number) => string;
  /** Where a fresh screenshot appears before gliding onto its peg. */
  origin: { x: number; y: number };
  pet: { x: number; y: number };
  nail: { x: number; y: number } | null;
  box: React.CSSProperties;
  /** Rolling up: back into the notch, or into the tab. */
  away: { x: number; y: number };
  /** How far below the string the newer / older arrows sit. */
  endDy: number;
  /** The biggest a picture may be (page px): smaller when more of them share the line. */
  maxW: number;
  maxH: number;
  /** Where the cord itself is tied: the hooks at its ends (top), or the tab and a nail (side). */
  span: { a: [number, number]; b: [number, number] };
  /** The hooks or nails to draw. */
  hooks: [number, number][];
  /** Thin strings that hold the hooks up from the notch's corners (top only). */
  guys: ((pillW: number) => string) | null;
}

/** A picture's size on the line. */
export function photoSize(item: { w: number; h: number }, maxW: number, maxH: number) {
  const fit = Math.min(maxW / item.w, maxH / item.h, 1);
  return { w: Math.max(30, Math.round(item.w * fit)), h: Math.max(24, Math.round(item.h * fit)) };
}

export function geometry(side: "left" | "right" | null, count: number, big = false): LineGeo {
  // Pictures shrink a little when more of them share the line, so they never overlap.
  const [capW, capH] = big && !side ? [150, 112] : [88, 64];
  const fit = (gap: number) => ({ maxW: Math.min(capW, Math.max(46, gap - 10)), maxH: Math.min(capH, Math.max(36, (gap - 10) * 0.72)) });
  if (!side) {
    const W = big ? lineWidth() : 720, MID = W / 2;
    // The same gentle sag, however long the line: the ends sit about 16–18 px higher.
    const SAG = big ? { from: 40, to: W - 40, low: 78, k: 18 / (MID - 40) ** 2 } : { from: 40, to: 680, low: 60, k: 0.00016 };
    const sagY = (x: number) => SAG.low - SAG.k * (x - MID) ** 2;
    return {
      W,
      H: big ? 214 : 172,
      slots: count,
      // Bigger pictures need more room at the ends, clear of the newer / older arrows.
      slotX: Array.from({ length: count }, (_, i) => (big ? 160 : 118) + i * ((W - (big ? 320 : 236)) / (count - 1))),
      ...fit((W - (big ? 320 : 236)) / (count - 1)),
      sagY,
      path: (pillW) => {
        const l = MID - pillW / 2 + 16;
        const r = MID + pillW / 2 - 16;
        let d = `M${l} -4 C${l - 120} 4 ${SAG.from + 30} ${sagY(SAG.from) - 14} ${SAG.from} ${sagY(SAG.from).toFixed(1)}`;
        for (let x = SAG.from + 10; x <= SAG.to; x += 10) d += ` L${x} ${sagY(x).toFixed(1)}`;
        return d + ` C${SAG.to - 30} ${sagY(SAG.to) - 14} ${r + 120} 4 ${r} -4`;
      },
      origin: { x: MID, y: 46 },
      pet: { x: SAG.to + 2, y: sagY(SAG.to) - 30 },
      nail: null,
      span: { a: [SAG.from, sagY(SAG.from)], b: [SAG.to, sagY(SAG.to)] },
      hooks: [
        [SAG.from, sagY(SAG.from)],
        [SAG.to, sagY(SAG.to)],
      ],
      // Pulled nearly straight by the weight below, with just a little give.
      guys: (pillW) => {
        const l = MID - pillW / 2 + 16;
        const r = MID + pillW / 2 - 16;
        const [ax, ay] = [SAG.from, sagY(SAG.from)];
        const [bx, by] = [SAG.to, sagY(SAG.to)];
        return `M${l} -2 Q${((l + ax) / 2).toFixed(1)} ${(ay / 2 + 5).toFixed(1)} ${ax} ${ay.toFixed(1)} M${r} -2 Q${((r + bx) / 2).toFixed(1)} ${(by / 2 + 5).toFixed(1)} ${bx} ${by.toFixed(1)}`;
      },
      box: { top: "100%", left: "50%", translate: "-50% 0" },
      away: { x: 0, y: -16 },
      endDy: 10,
    };
  }
  // Side deck: from the tab's inner edge to a nail, sagging gently in the middle.
  const W = 520, MID = W / 2, END = 16, LOW = 64, NAIL = 22;
  const nailX = side === "right" ? NAIL : W - NAIL;
  const sagY = (x: number) => END + (LOW - END) * (1 - ((x - MID) / (MID - NAIL)) ** 2);
  const slots = count;
  return {
    ...fit((W - 184) / (slots - 1)),
    W,
    H: 176,
    slots,
    slotX: Array.from({ length: slots }, (_, i) => 92 + i * ((W - 184) / (slots - 1))),
    sagY,
    path: () => {
      const [a, z] = side === "right" ? [W, NAIL] : [0, W - NAIL];
      let d = `M${a} ${END}`;
      const step = a < z ? 10 : -10;
      for (let x = a + step; step > 0 ? x <= z : x >= z; x += step) d += ` L${x} ${sagY(x).toFixed(1)}`;
      return d;
    },
    origin: { x: side === "right" ? W - 70 : 70, y: 30 },
    pet: { x: nailX, y: END - 34 },
    nail: { x: nailX, y: END },
    span: { a: [side === "right" ? W : 0, END], b: [nailX, END] },
    hooks: [[nailX, END]],
    guys: null,
    box: side === "right" ? { top: 4, right: "100%", marginRight: 6 } : { top: 4, left: "100%", marginLeft: 6 },
    away: { x: side === "right" ? 24 : -24, y: 0 },
    endDy: 84,
  };
}

/** A calm ease-out for the glide onto the peg. */
const SETTLE: [number, number, number, number] = [0.32, 0.72, 0, 1];
/** Smooth, not bouncy: the line should feel calm. */
const GLIDE = { type: "spring", stiffness: 140, damping: 22, mass: 0.9 } as const;

export function Clothesline({ pillW, side = null }: { pillW: number; side?: "left" | "right" | null }) {
  // Subscribed so changing the count in Settings redraws the line right away.
  useSettings((s) => s.clotheslineCount);
  useSettings((s) => s.lineBig);
  const g = geometry(side, lineSlots(!!side), bigLines());
  const all = useLinePictures();
  const offset = useLine((s) => s.offset);
  const fresh = useLine((s) => s.fresh);
  const closing = useLine((s) => s.closing);
  const showPet = useSettings((s) => s.petEnabled);
  const out = usePet((s) => s.out);
  const shown = all.slice(offset, offset + g.slots);
  const older = Math.max(0, all.length - offset - g.slots);
  // Which way the pictures slide when you scroll.
  const lastOffset = useRef(offset);
  const dir = offset >= lastOffset.current ? 1 : -1;
  lastOffset.current = offset;
  const wheelAt = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const rope = useRope({
    xs: g.slotX,
    base: g.sagY,
    a: g.span.a,
    b: g.span.b,
    // Bigger pictures weigh the cord down more.
    loads: g.slotX.map((_, i) => {
      const it = shown[i];
      if (!it) return 0;
      const { w, h } = photoSize(it, g.maxW, g.maxH);
      return Math.min(1, 0.35 + (w * h) / (g.maxW * g.maxH) * 0.65);
    }),
  });
  // A picture just taken lands on its peg: the cord gives under it.
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => rope.kick(0, 150, 34), 1250);
    return () => clearTimeout(t);
  }, [fresh]);
  // Scrolling slides the pictures along: they swing a little as they settle.
  const firstOffset = useRef(true);
  useEffect(() => {
    if (firstOffset.current) return void (firstOffset.current = false);
    g.slotX.forEach((_, i) => setTimeout(() => rope.kick(i, 30, -26 * dir), 120 + i * 40));
  }, [offset]);
  return (
    <motion.div
      ref={box}
      data-hit-extra
      className="absolute"
      style={{ width: g.W, height: g.H, ...g.box }}
      onPointerMove={(e) => {
        const r = box.current?.getBoundingClientRect();
        if (r) rope.brush(e.clientX - r.left, e.clientY - r.top);
      }}
      onPointerEnter={() => setLineHovered(true)}
      onPointerLeave={() => setLineHovered(false)}
      // Clicks on the line are the line's: they mustn't open the island above it.
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => {
        e.stopPropagation();
        const now = performance.now();
        if (now - wheelAt.current < 140) return;
        wheelAt.current = now;
        scrollLine(e.deltaY + e.deltaX > 0 ? 1 : -1);
      }}
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, ...g.away, transition: { duration: 0.26, ease: [0.4, 0, 1, 1] } }}
    >
      <Cord g={g} pillW={pillW} rope={rope} color="#d8c7a6" twist="#f6ecd8" from={side === "right" ? "right" : side === "left" ? "left" : "center"} closing={closing} />

      <AnimatePresence initial custom={dir} mode="popLayout">
        {shown.map((it, i) => (
          <Photo
            key={it.id}
            item={it}
            x={g.slotX[i]}
            y={g.sagY(g.slotX[i])}
            maxW={g.maxW}
            maxH={g.maxH}
            origin={g.origin}
            fresh={it.id === fresh}
            delay={fresh ? 0 : 0.26 + order(i, shown.length, side) * 0.05}
            leaveDelay={(Math.max(1, shown.length) - 1 - order(i, shown.length, side)) * 0.035}
            leaving={closing}
            dir={dir}
            swing={rope.bind(i)}
          />
        ))}
      </AnimatePresence>

      {/* newer / older, on the string's ends */}
      <EndButton g={g} side="left" show={offset > 0 && !closing} onClick={() => scrollLine(-g.slots + 1)} label="Newer" />
      <EndButton g={g} side="right" show={older > 0 && !closing} onClick={() => scrollLine(g.slots - 1)} label={`${older} older`} />

      <motion.button
        className="absolute right-2 bottom-1 rounded-full bg-[#0b0b0f]/90 px-2.5 py-1 text-[10.5px] font-medium text-ink-2 ring-1 ring-white/10 transition-colors hover:text-ink"
        initial={{ opacity: 0, y: -4 }}
        animate={closing ? { opacity: 0, y: -4, transition: { duration: 0.12 } } : { opacity: 1, y: 0, transition: { delay: 0.45 } }}
        onClick={() => {
          closeLine();
          useIsland.getState().expand("clipboard", "images", true);
        }}
      >
        See all{all.length > g.slots ? ` · ${all.length}` : ""}
      </motion.button>

      {/* It comes out of the notch's bottom edge (or out of the tab on the side deck). */}
      {showPet && !out && <LinePet rope={rope} home={side ? [side === "right" ? g.W + 6 : -6, 22] : [g.W / 2, -2]} closing={closing} />}
    </motion.div>
  );
}

function EndButton({ g, side, show, onClick, label }: { g: LineGeo; side: "left" | "right"; show: boolean; onClick: () => void; label: string }) {
  const x = side === "left" ? 50 : g.W - 50;
  return (
    <AnimatePresence>
      {show && (
        <motion.button
          title={label}
          aria-label={label}
          onClick={onClick}
          className="absolute grid h-7 w-7 place-items-center rounded-full bg-[#0b0b0f]/90 text-ink-2 ring-1 ring-white/12 transition-colors hover:text-ink"
          style={{ left: x - 14, top: g.sagY(x) + g.endDy }}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.92 }}
        >
          {side === "left" ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
        </motion.button>
      )}
    </AnimatePresence>
  );
}

/** Where slot `i` comes in the drop-in order: the middle first (nearest the notch), then outwards; from the tab on the side deck. */
function order(i: number, n: number, side: "left" | "right" | null) {
  if (side === "right") return n - 1 - i;
  if (side === "left") return i;
  const mid = (n - 1) / 2;
  return Math.round(Math.abs(i - mid) * 2);
}

function Photo({ item, x, y, maxW, maxH, origin, fresh, delay, leaveDelay, leaving, dir, swing }: { item: LineItem; x: number; y: number; maxW: number; maxH: number; origin: { x: number; y: number }; fresh: boolean; delay: number; leaveDelay: number; leaving: boolean; dir: number; swing: (el: HTMLElement | null) => void }) {
  const [hover, setHover] = useState(false);
  const { w, h } = photoSize(item, maxW, maxH);
  // Just taken: it pops up big under the notch, holds for a beat, then glides onto its peg and
  // settles with a soft swing. Others drop in (or slide along when you scroll).
  const cx = origin.x - x;
  const cy = origin.y;
  const anim = fresh
    ? {
        initial: { x: cx, y: cy, scale: 1.7, rotate: 0, opacity: 0 },
        animate: { x: [cx, cx, 0], y: [cy, cy, 0], scale: [1.7, 2.1, 2.1, 1], opacity: [0, 1, 1, 1], rotate: [0, 0, 0, 4, -2.4, 1, 0] },
        transition: {
          x: { duration: 1.3, times: [0, 0.42, 1], ease: SETTLE },
          y: { duration: 1.3, times: [0, 0.42, 1], ease: SETTLE },
          scale: { duration: 1.3, times: [0, 0.14, 0.42, 1], ease: SETTLE },
          opacity: { duration: 1.3, times: [0, 0.12, 0.5, 1] },
          rotate: { duration: 2.2, times: [0, 0.3, 0.5, 0.64, 0.76, 0.88, 1], ease: "easeInOut" },
          layout: { type: "spring", stiffness: 220, damping: 30 },
        },
      }
    : {
        // Dropped onto the peg from just above: a short fall, then the peg catches it and it
        // swings to rest (the cord itself bounces in the physics).
        initial: { x: 0, y: -34, scale: 0.9, rotate: 7 * (x < origin.x ? -1 : 1), opacity: 0 },
        animate: { x: 0, y: 0, scale: 1, opacity: 1, rotate: [7 * (x < origin.x ? -1 : 1), -3 * (x < origin.x ? -1 : 1), 1.2 * (x < origin.x ? -1 : 1), 0] },
        transition: {
          x: { ...GLIDE, delay },
          y: { type: "spring", stiffness: 300, damping: 17, mass: 0.8, delay },
          scale: { duration: 0.3, ease: "easeOut", delay },
          opacity: { duration: 0.18, delay },
          rotate: { duration: 1.1, ease: "easeOut", delay, times: [0, 0.35, 0.7, 1] },
          layout: { type: "spring", stiffness: 220, damping: 30 },
        },
      };
  // Rolling up: lifted off its peg and pulled back up into the notch, the ends first.
  const away = { x: cx, y: -y - 14, scale: 0.3, rotate: 0, opacity: 0, transition: { duration: 0.3, ease: [0.55, 0, 0.8, 0.4] as [number, number, number, number], delay: leaveDelay } };
  return (
    <motion.div
      layout="position"
      className="absolute"
      style={{ left: x - w / 2 - 3, top: y - 4, originX: 0.5, originY: 0, zIndex: fresh ? 20 : hover ? 10 : 1 }}
      initial={anim.initial}
      animate={leaving ? away : anim.animate}
      exit={{ opacity: 0, x: -40 * dir, transition: { duration: 0.2 } }}
      transition={anim.transition as Transition}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
    >
      {/* swings from the peg (driven by the cord's physics) */}
      <div ref={swing} style={{ transformOrigin: "50% 0", willChange: "transform" }}>
        <motion.div animate={{ scale: hover ? 1.08 : 1 }} transition={{ type: "spring", stiffness: 420, damping: 26 }} style={{ originY: 0 }} className="relative">
          <div
            {...fileDragProps(item.path)}
            onClick={() => void api.openPath(item.path)}
            aria-label="Screenshot: drag it into any app, click to open"
            // A photo print: a warm paper border, a little deeper at the bottom, and a soft
            // shadow that falls below it.
            className="relative cursor-grab rounded-[3px] p-[3px] pb-[7px] active:cursor-grabbing"
            style={{ background: "linear-gradient(180deg, #fbf8f2 0%, #efe9dd 100%)", boxShadow: "0 1px 0 rgb(255 255 255 / 0.6) inset, 0 10px 18px -8px rgba(0,0,0,0.75), 0 2px 4px rgba(0,0,0,0.35)" }}
          >
            <div className="relative overflow-hidden rounded-[1.5px] bg-black/20" style={{ width: w, height: h }}>
              <ClipThumb path={item.path} className="block h-full w-full object-cover" />
              {/* a faint sheen, as on glossy paper */}
              <span className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(125deg, rgb(255 255 255 / 0.14) 0%, rgb(255 255 255 / 0) 38%, rgb(0 0 0 / 0.06) 100%)" }} />
            </div>
          </div>
          <Peg />
          <AnimatePresence>{hover && <Actions item={item} />}</AnimatePresence>
        </motion.div>
      </div>
    </motion.div>
  );
}

/** A wooden clothes peg: two halves with a steel spring, clipped over the cord. */
export function Peg() {
  return (
    <svg width="10" height="22" viewBox="0 0 10 22" className="pointer-events-none absolute -top-[12px] left-1/2 -translate-x-1/2 overflow-visible" style={{ filter: "drop-shadow(0 1.5px 1.2px rgb(0 0 0 / 0.55))" }}>
      <defs>
        <linearGradient id="peg-wood" x1="0" x2="1">
          <stop offset="0" stopColor="#a06c43" />
          <stop offset="0.45" stopColor="#e6c296" />
          <stop offset="1" stopColor="#9a653d" />
        </linearGradient>
      </defs>
      {/* the two halves, slightly flared where they grip */}
      <path d="M0.6 0.8 Q0.4 0 1.4 0 H4.6 V20.2 Q4.6 21.4 3.4 21.6 L1.8 21.6 Q0.9 21.4 1 20.4 Z" fill="url(#peg-wood)" />
      <path d="M5.4 0 H8.6 Q9.6 0 9.4 0.8 L9 20.4 Q9.1 21.4 8.2 21.6 L6.6 21.6 Q5.4 21.4 5.4 20.2 Z" fill="url(#peg-wood)" />
      <path d="M5 1 V21" stroke="#5b3a22" strokeOpacity="0.55" strokeWidth="0.7" />
      {/* the wood's grain */}
      <path d="M2.3 3 V18 M7.6 3 V18" stroke="#7a4d2c" strokeOpacity="0.22" strokeWidth="0.5" />
      {/* the spring */}
      <rect x="-0.2" y="8.2" width="10.4" height="3.2" rx="1.6" fill="#c8ccd3" stroke="#6f747d" strokeWidth="0.6" />
      <path d="M1.6 8.4 V11.2 M3.4 8.4 V11.2 M6.6 8.4 V11.2 M8.4 8.4 V11.2" stroke="#8d929b" strokeWidth="0.5" />
    </svg>
  );
}

/**
 * The cord: a soft shadow, the twisted cotton itself (a base strand with a lighter twist running
 * along it) and the hooks or nail it's tied to, plus the thin strings up to the notch.
 */
export function Cord({ g, pillW, rope, color, twist, guys = true, hooks, drops, from = "center", closing = false, delay = 0 }: { g: LineGeo; pillW: number; rope: RopeSim; color: string; twist: string; guys?: boolean; hooks?: [number, number][]; drops?: string | null; from?: "center" | "left" | "right"; closing?: boolean; delay?: number }) {
  const pts = hooks ?? g.hooks;
  // It unrolls out of the notch (from the middle outwards), or out of the side tab, and rolls
  // back the same way. (The clip reaches well above the box: the strings up to the notch or to
  // the line above live there.)
  const shut = from === "center" ? "inset(-400px 50% -40px 50%)" : from === "right" ? "inset(-400px 0% -40px 100%)" : "inset(-400px 100% -40px 0%)";
  const open = "inset(-400px 0% -40px 0%)";
  return (
    <motion.svg
      width={g.W}
      height={g.H}
      className="pointer-events-none absolute inset-0 overflow-visible"
      initial={{ clipPath: shut, opacity: 0.6 }}
      animate={closing ? { clipPath: shut, opacity: 0, transition: { clipPath: { duration: 0.34, ease: [0.55, 0, 0.8, 0.4], delay: 0.24 }, opacity: { duration: 0.12, delay: 0.5 } } } : { clipPath: open, opacity: 1, transition: { clipPath: { duration: 0.46, ease: [0.16, 1, 0.3, 1], delay }, opacity: { duration: 0.2, delay } } }}
    >
      {guys && g.guys && <path d={g.guys(pillW)} fill="none" stroke={color} strokeOpacity={0.55} strokeWidth={0.9} strokeLinecap="round" style={{ filter: "drop-shadow(0 1px 0.6px rgb(0 0 0 / 0.5))" }} />}
      {/* hanging from the line above: a taut string from its hook down to this one's */}
      {drops && (
        <>
          <path d={drops} fill="none" stroke="black" strokeOpacity={0.3} strokeWidth={2} transform="translate(1.5 0)" style={{ filter: "blur(1.2px)" }} />
          <path d={drops} fill="none" stroke="#d8c7a6" strokeWidth={1.3} strokeLinecap="round" />
          <path d={drops} fill="none" stroke="#f6ecd8" strokeOpacity={0.7} strokeWidth={0.6} strokeDasharray="1.6 1.8" />
        </>
      )}
      {/* shadow, a little below and blurred */}
      <path ref={rope.cord} fill="none" stroke="black" strokeOpacity={0.35} strokeWidth={2.6} strokeLinecap="round" transform="translate(0 3)" style={{ filter: "blur(1.6px)" }} />
      <path ref={rope.cord} fill="none" stroke={color} strokeWidth={2.3} strokeLinecap="round" />
      <path ref={rope.cord} fill="none" stroke={twist} strokeOpacity={0.85} strokeWidth={1.05} strokeDasharray="2.4 2.2" strokeLinecap="round" />
      {pts.map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          {/* a small brass screw-hook */}
          <circle r={3.4} fill="#7a6248" />
          <circle r={2.4} fill="#d9b779" />
          <circle r={0.9} cx={-0.7} cy={-0.7} fill="#fff3d6" opacity={0.8} />
        </g>
      ))}
    </motion.svg>
  );
}

function Actions({ item }: { item: LineItem }) {
  const run = (id: ActionId) => async () => {
    const files = await api.workshopProbe([item.path]);
    const action = FAN_ACTIONS[id];
    const choice = action.choices(files, useWorkshop.getState())[0];
    if (choice) void startJob(action, choice, files);
  };
  const btns = [
    { icon: ScanText, label: "Copy the text in it", onClick: run("text") },
    { icon: Minimize2, label: "Shrink it", onClick: run("shrink") },
    { icon: ExternalLink, label: "Open", onClick: () => void api.openPath(item.path) },
    { icon: X, label: "Take it down", onClick: () => unhang(item.id) },
  ];
  return (
    <motion.div
      className="absolute top-full left-1/2 mt-1.5 flex -translate-x-1/2 gap-0.5 rounded-full bg-[#0b0b0f]/95 p-0.5 ring-1 ring-white/10"
      initial={{ opacity: 0, y: -4, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4, scale: 0.9, transition: { duration: 0.1 } }}
      transition={{ type: "spring", stiffness: 520, damping: 30 }}
    >
      {btns.map((b) => (
        <button key={b.label} title={b.label} aria-label={b.label} onClick={b.onClick} className="grid h-[22px] w-[22px] place-items-center rounded-full text-ink-2 transition-colors hover:bg-white/12 hover:text-ink">
          <b.icon size={12} />
        </button>
      ))}
    </motion.div>
  );
}

/**
 * The pet on the line: it jumps out of the notch onto the cord as the line comes down, then
 * lives there for a while: wanders along it, hops between the pictures, looks around, sits, now
 * and then nods off. Click it and it's delighted. When the line rolls up it jumps back into the
 * notch. Its feet stay on the cord (the cord dips under it) — see `ride` in rope.ts.
 */
function LinePet({ rope, home, closing }: { rope: RopeSim; home: [number, number]; closing: boolean }) {
  const kind = usePet((s) => s.kind);
  const pal = usePet((s) => s.palette);
  const [pose, setPose] = useState<Pose>("excited");
  const alive = useRef(true);
  const busy = useRef(false);
  // Out of the notch, onto the line, a little way out from the middle.
  useEffect(() => {
    alive.current = true;
    const [a, b] = rope.span();
    const mid = Math.max(a, Math.min(b, home[0]));
    const land = mid + (Math.random() < 0.5 ? -1 : 1) * Math.min(90, (b - a) / 4) * (0.5 + Math.random() * 0.5);
    const t = setTimeout(() => {
      setPose("excited");
      void rope.ride({ kind: "jump", from: home, to: Math.max(a, Math.min(b, land)) }).then(() => alive.current && setPose("happy"));
    }, 380);
    return () => {
      alive.current = false;
      clearTimeout(t);
    };
  }, []);
  // Life on the line: something new every couple of seconds.
  useEffect(() => {
    if (closing) return;
    let t: ReturnType<typeof setTimeout>;
    const next = (wait: number) =>
      (t = setTimeout(async () => {
        if (!alive.current || busy.current || rope.riderX() == null) return next(1200);
        busy.current = true;
        const [a, b] = rope.span();
        const x = rope.riderX()!;
        const roll = Math.random();
        if (roll < 0.42) {
          // wander to another spot (not too far)
          const to = Math.max(a, Math.min(b, x + (Math.random() * 2 - 1) * Math.max(60, (b - a) * 0.35)));
          setPose("walk");
          await rope.ride({ kind: "walk", to });
          if (alive.current) setPose(Math.random() < 0.5 ? "curious" : "idle");
        } else if (roll < 0.64) {
          setPose("happy");
          await rope.ride({ kind: "hop" });
          if (Math.random() < 0.4) await rope.ride({ kind: "hop" });
        } else if (roll < 0.8) setPose("curious");
        else if (roll < 0.92) setPose("idle");
        else setPose(Math.random() < 0.5 ? "yawn" : "sleep");
        busy.current = false;
        next(1600 + Math.random() * 2600);
      }, wait));
    next(2200);
    return () => clearTimeout(t);
  }, [closing]);
  // Rolling up: back into the notch first.
  useEffect(() => {
    if (!closing) return;
    setPose("excited");
    void rope.ride({ kind: "leave", to: home });
  }, [closing]);
  return (
    <div
      ref={rope.rider}
      role="button"
      aria-label="Your pet, on the line"
      title="Say hi"
      onClick={async () => {
        if (busy.current) return;
        busy.current = true;
        setPose("love");
        await rope.ride({ kind: "hop" });
        busy.current = false;
      }}
      className="absolute top-0 left-0 z-30 h-[34px] w-[40px] cursor-pointer opacity-0 will-change-transform data-[face=left]:[&>div]:-scale-x-100"
    >
      <div className="h-full w-full">
        <PetSvg kind={kind} pose={pose} palette={paletteOf(kind, pal)} accessory="none" />
      </div>
    </div>
  );
}

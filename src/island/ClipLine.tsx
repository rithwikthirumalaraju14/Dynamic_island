/**
 * The clipboard line: copied text, links and colours as little notes on their own string, under
 * the island (and under the screenshot line when that's out too). Click a note to copy it again,
 * drag it into any app, hover for pin / take down.
 */
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronLeft, ChevronRight, Copy, Link2, Pin, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { isTauri } from "../lib/bridge";
import { fileDragProps } from "../lib/fileDrag";
import { play } from "../lib/sound";
import { clipSlots, closeClipLine, scrollClipLine, setClipLineHovered, unhangClip, useClipLine, useClipNotes, type ClipNote } from "../state/clipline";
import { useIsland } from "../state/island";
import { useStash } from "../state/stash";
import { bigLines, lineSlots } from "../state/clothesline";
import { useSettings } from "../state/settings";
import { Cord, geometry, Peg } from "./Clothesline";
import { useRope } from "./rope";

const NOTE = { w: 104, h: 60 };

export function ClipLine({ side = null, below: belowProp = false }: { side?: "left" | "right" | null; below?: boolean }) {
  // While it rolls up it stays where it was, even if the line above has already gone.
  const closingNow = useClipLine((st) => st.closing);
  const belowWas = useRef(belowProp);
  if (!closingNow) belowWas.current = belowProp;
  const below = closingNow ? belowWas.current : belowProp;
  const all = useClipNotes();
  const offset = useClipLine((s) => s.offset);
  const fresh = useClipLine((s) => s.fresh);
  const closing = useClipLine((s) => s.closing);
  useSettings((s) => s.lineBig);
  const big = bigLines() && !side;
  const g = geometry(side, clipSlots(!!side), big);
  const shown = all.slice(offset, offset + g.slots);
  const older = Math.max(0, all.length - offset - g.slots);
  const wheelAt = useRef(0);
  // Below the screenshot line when both are out.
  const box = below ? { ...g.box, top: side ? 4 + g.H : `calc(100% + ${geometry(null, 6, big).H - 6}px)` } : g.box;
  // Hung under the screenshot line (top of the screen): a plain sag between two nails, since
  // it can't reach the notch's corners.
  const hung = below && !side;
  const a: [number, number] = hung ? [40, g.sagY(40)] : g.span.a;
  const b: [number, number] = hung ? [g.W - 40, g.sagY(g.W - 40)] : g.span.b;
  const rope = useRope({ xs: g.slotX, base: g.sagY, a, b, loads: g.slotX.map((_, i) => (shown[i] ? 0.55 : 0)) });
  const fresh0 = useRef(fresh);
  useEffect(() => {
    if (!fresh || fresh === fresh0.current) return;
    fresh0.current = fresh;
    const t = setTimeout(() => rope.kick(0, 120, 30), 350);
    return () => clearTimeout(t);
  }, [fresh]);
  const boxRef = useRef<HTMLDivElement>(null);
  // Hung under the screenshot line: its hooks hang from that line's hooks on short strings, so
  // it's clearly tied to something (not floating in the air).
  const drops = (() => {
    if (!below) return null;
    const up = geometry(side, lineSlots(!!side), big);
    const dy = side ? g.H : up.H - 6; // how far below the upper line this one's box starts
    const mine = hung ? [a, b] : g.hooks;
    let d = "";
    for (const [ux, uy] of up.hooks) {
      const to = mine.find(([x]) => Math.abs(x - ux) < 3);
      if (to) d += `M${ux} ${(uy - dy).toFixed(1)} L${to[0]} ${to[1].toFixed(1)} `;
    }
    return d || null;
  })();
  return (
    <motion.div
      ref={boxRef}
      data-hit-extra
      className="absolute"
      style={{ width: g.W, height: g.H, ...box }}
      onPointerMove={(e) => {
        const r = boxRef.current?.getBoundingClientRect();
        if (r) rope.brush(e.clientX - r.left, e.clientY - r.top);
      }}
      onPointerEnter={() => setClipLineHovered(true)}
      onPointerLeave={() => setClipLineHovered(false)}
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => {
        e.stopPropagation();
        const now = performance.now();
        if (now - wheelAt.current < 140) return;
        wheelAt.current = now;
        scrollClipLine(e.deltaY + e.deltaX > 0 ? 1 : -1);
      }}
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, ...g.away, transition: { duration: 0.24, ease: [0.4, 0, 1, 1] } }}
    >
      {/* a blue-grey twine, so the two lines read apart */}
      <Cord g={g} pillW={200} rope={rope} color="#aab6d6" twist="#e3e9fb" guys={!hung} hooks={hung ? [a, b] : g.hooks} drops={drops} from={side === "right" ? "right" : side === "left" ? "left" : "center"} closing={closing} delay={below ? 0.12 : 0} />
      <AnimatePresence initial mode="popLayout">
        {shown.map((n, i) => (
          <Note key={n.id} note={n} x={g.slotX[i]} y={g.sagY(g.slotX[i])} fresh={n.id === fresh} delay={0.3 + (side === "right" ? shown.length - 1 - i : i) * 0.05} k={big ? 1.32 : 1} swing={rope.bind(i)} leaving={closing} leaveDelay={(shown.length - 1 - i) * 0.03} up={-g.sagY(g.slotX[i]) - 40} />
        ))}
      </AnimatePresence>
      {offset > 0 && !closing && <End x={50} y={g.sagY(50) + g.endDy} label="Newer" onClick={() => scrollClipLine(-g.slots + 1)} icon={<ChevronLeft size={15} />} />}
      {older > 0 && !closing && <End x={g.W - 50} y={g.sagY(g.W - 50) + g.endDy} label={`${older} older`} onClick={() => scrollClipLine(g.slots - 1)} icon={<ChevronRight size={15} />} />}
      <motion.button
        className="absolute right-2 bottom-1 rounded-full bg-[#0b0b0f]/90 px-2.5 py-1 text-[10.5px] font-medium text-ink-2 ring-1 ring-white/10 transition-colors hover:text-ink"
        initial={{ opacity: 0, y: -4 }}
        animate={closing ? { opacity: 0, transition: { duration: 0.12 } } : { opacity: 1, y: 0, transition: { delay: 0.4 } }}
        onClick={() => {
          closeClipLine();
          useIsland.getState().expand("clipboard", null, true);
        }}
      >
        All copied{all.length > g.slots ? ` · ${all.length}` : ""}
      </motion.button>
    </motion.div>
  );
}

function End({ x, y, label, onClick, icon }: { x: number; y: number; label: string; onClick: () => void; icon: React.ReactNode }) {
  return (
    <motion.button
      title={label}
      aria-label={label}
      onClick={onClick}
      className="absolute grid h-7 w-7 place-items-center rounded-full bg-[#0b0b0f]/90 text-ink-2 ring-1 ring-white/12 hover:text-ink"
      style={{ left: x - 14, top: y }}
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      whileHover={{ scale: 1.1 }}
      whileTap={{ scale: 0.92 }}
    >
      {icon}
    </motion.button>
  );
}

async function copyBack(text: string) {
  if (isTauri) await writeText(text);
  else await navigator.clipboard?.writeText(text).catch(() => {});
  play("tick");
}

/** One note: paper for text, a card for a link, a paint swatch for a colour. */
function Note({ note, x, y, fresh, delay, k = 1, swing, leaving, leaveDelay, up }: { note: ClipNote; x: number; y: number; fresh: boolean; delay: number; k?: number; swing: (el: HTMLElement | null) => void; leaving: boolean; leaveDelay: number; up: number }) {
  const [hover, setHover] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void copyBack(note.text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1000);
    });
  return (
    <motion.div
      layout="position"
      className="absolute"
      style={{ left: x - NOTE.w / 2, top: y - 4, originX: 0.5, originY: 0, zIndex: hover ? 10 : 1 }}
      initial={fresh ? { y: -46, rotate: -10, opacity: 0, scale: 1.25 } : { y: -18, rotate: 5, opacity: 0 }}
      animate={leaving ? { y: up, opacity: 0, scale: 0.4, rotate: 0, transition: { duration: 0.28, ease: [0.55, 0, 0.8, 0.4], delay: leaveDelay } } : { y: 0, opacity: 1, scale: 1, rotate: fresh ? [-10, 6, -3, 1.2, 0] : [5, -1.5, 0] }}
      exit={{ opacity: 0, y: -20, transition: { duration: 0.16 } }}
      transition={{ y: { type: "spring", stiffness: 150, damping: 20, delay }, opacity: { duration: 0.25, delay }, scale: { duration: 0.5, delay }, rotate: { duration: fresh ? 1.4 : 0.9, ease: "easeOut", delay }, layout: { type: "spring", stiffness: 220, damping: 30 } }}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
    >
      <div ref={swing} style={{ transformOrigin: "50% 0", willChange: "transform" }}>
      <motion.div animate={{ scale: (hover ? 1.07 : 1) * k }} transition={{ type: "spring", stiffness: 420, damping: 26 }} style={{ originY: 0 }} className="relative">
        <div
          {...fileDragProps({ text: note.text })}
          onClick={copy}
          aria-label={`Copied ${note.kind}: click to copy it again, drag it into any app`}
          className="cursor-grab overflow-hidden rounded-[5px] shadow-[0_6px_14px_-4px_rgba(0,0,0,0.7)] active:cursor-grabbing"
          style={{ width: NOTE.w, height: NOTE.h }}
        >
          <NoteFace note={note} />
          <AnimatePresence>
            {copied && (
              <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 grid place-items-center bg-black/55 text-white">
                <span className="flex items-center gap-1 text-[10.5px] font-semibold">
                  <Check size={12} /> Copied
                </span>
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <Peg />
        <AnimatePresence>{hover && <NoteActions note={note} onCopy={copy} />}</AnimatePresence>
      </motion.div>
      </div>
    </motion.div>
  );
}

function NoteFace({ note }: { note: ClipNote }) {
  if (note.kind === "color")
    return (
      <div className="flex h-full flex-col bg-[#f7f4ee]">
        <div className="flex-1" style={{ background: note.text.trim() }} />
        <div className="px-1.5 py-[3px] font-mono text-[9.5px] font-semibold text-[#3a3530]">{note.text.trim().slice(0, 22)}</div>
      </div>
    );
  if (note.kind === "link")
    return (
      <div className="flex h-full flex-col gap-0.5 bg-[#eef1ff] px-2 py-1.5 text-[#1f2450]">
        <span className="flex items-center gap-1 text-[10px] font-bold">
          <Link2 size={10} className="shrink-0" />
          <span className="truncate">{note.host ?? "Link"}</span>
        </span>
        <span className="line-clamp-2 text-[9px] leading-tight break-all opacity-70">{note.text}</span>
      </div>
    );
  // Text: a slip of paper, a few lines of it.
  return (
    <div className="h-full bg-[#fff6d8] px-2 py-1.5 text-[9.5px] leading-[1.32] text-[#3a3226]" style={{ backgroundImage: "repeating-linear-gradient(transparent 0 11.5px, rgb(160 130 60 / 0.16) 11.5px 12.5px)" }}>
      <span className="line-clamp-4 break-words whitespace-pre-line">{note.text.trim()}</span>
    </div>
  );
}

function NoteActions({ note, onCopy }: { note: ClipNote; onCopy: () => void }) {
  const btns = [
    { icon: Copy, label: "Copy again", onClick: onCopy },
    { icon: Pin, label: note.pinned ? "Unpin" : "Pin in Library", onClick: () => useStash.getState().togglePin(note.id) },
    { icon: X, label: "Take it down", onClick: () => unhangClip(note.id) },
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
        <button key={b.label} title={b.label} aria-label={b.label} onClick={b.onClick} className={`grid h-[22px] w-[22px] place-items-center rounded-full transition-colors hover:bg-white/12 hover:text-ink ${b.icon === Pin && note.pinned ? "text-[var(--accent-ink)]" : "text-ink-2"}`}>
          <b.icon size={12} />
        </button>
      ))}
    </motion.div>
  );
}

/**
 * The agent dock window: your live agents' pets standing just above the taskbar, each with a
 * speech bubble saying what it's doing. A pet that needs you hops and its bubble offers
 * Allow / Deny (or Answer); click a pet to jump to its agent's window.
 *
 * The window is mostly empty and click-through; only the pets' area takes the mouse (we report
 * it as this window's hit rect). Motion is CSS transforms and opacity only.
 */
import { emitTo, listen } from "@tauri-apps/api/event";
import { spring } from "../ui/primitives";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence, motion } from "motion/react";
import { Check, Eye, EyeOff, GripHorizontal, PanelTop, RotateCcw, X, type LucideIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "../lib/bridge";
import { Tooltips } from "../ui/Tooltips";
import { cx } from "../lib/util";
import { AgentAvatar } from "../pet/AgentAvatar";
import type { DockAction, DockAgent } from "../state/agentDock";

const act = (a: DockAction) => void emitTo("main", "dock://action", a).catch(() => {});

function Bubble({ a, hover }: { a: DockAgent; hover: boolean }) {
  const waiting = a.state === "waiting";
  const done = a.state === "done";
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 4 }}
      transition={{ type: "spring", stiffness: 420, damping: 30 }}
      className={cx(
        "relative mb-1.5 max-w-[190px] rounded-2xl px-2.5 py-1.5 text-left shadow-[0_6px_18px_rgba(0,0,0,0.45)] ring-1",
        waiting ? "bg-[#1d1708] ring-warn/40" : done ? "bg-[#0d1a15] ring-good/30" : "bg-[#141419] ring-white/10",
      )}
    >
      <div className="flex min-w-0 items-center gap-1 text-[9.5px] font-semibold tracking-wide whitespace-nowrap uppercase" style={{ color: waiting ? "var(--color-warn)" : done ? "var(--color-good)" : a.color }}>
        <span className="shrink-0">{a.name}</span>
        {hover && a.project && <span className="min-w-0 truncate font-medium tracking-normal text-ink-4 normal-case">· {a.project}</span>}
      </div>
      <div className={cx("text-[11px] leading-snug", waiting ? "text-ink" : "text-ink-2", hover ? "line-clamp-3" : "line-clamp-1")}>{waiting && a.ask ? a.ask.title : a.detail}</div>
      {waiting && a.ask && (
        <div className="mt-1.5 flex gap-1">
          {a.ask.kind === "permission" ? (
            <>
              <button onClick={() => act({ type: "answer", askId: a.ask!.id, decision: { behavior: "deny" } })} className="flex h-6 items-center gap-1 rounded-full bg-white/10 px-2 text-[10.5px] font-semibold text-ink-2 hover:bg-white/16">
                <X size={10} /> Deny
              </button>
              <button
                onClick={() => act({ type: "answer", askId: a.ask!.id, decision: { behavior: "allow" } })}
                className="flex h-6 items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold text-black hover:brightness-110"
                style={{ background: a.color }}
              >
                <Check size={10} strokeWidth={3} /> Allow
              </button>
            </>
          ) : (
            <button onClick={() => act({ type: "open" })} className="flex h-6 items-center rounded-full px-2.5 text-[10.5px] font-semibold text-black" style={{ background: a.color }}>
              Answer
            </button>
          )}
        </div>
      )}
      {/* the bubble's tail */}
      <span className={cx("absolute -bottom-[5px] left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 ring-1", waiting ? "bg-[#1d1708] ring-warn/40" : done ? "bg-[#0d1a15] ring-good/30" : "bg-[#141419] ring-white/10")} style={{ clipPath: "polygon(100% 0, 100% 100%, 0 100%)" }} />
    </motion.div>
  );
}

const R = 52;
/** The dock's actions on a ring around the pet's head; they spring out one after another. */
function RadialMenu({ open, hiddenCount, onShowHidden, onHide, name }: { open: boolean; hiddenCount: number; onShowHidden: () => void; onHide: () => void; name: string }) {
  const items: { icon: LucideIcon; title: string; run: () => void; badge?: number }[] = [
    { icon: GripHorizontal, title: "Drag to move", run: () => {} },
    { icon: EyeOff, title: `Hide ${name}'s pet`, run: onHide },
    ...(hiddenCount ? [{ icon: Eye, title: `Show ${hiddenCount} hidden pet${hiddenCount > 1 ? "s" : ""}`, run: onShowHidden, badge: hiddenCount }] : []),
    { icon: RotateCcw, title: "Back to the corner", run: () => act({ type: "reset" }) },
    { icon: PanelTop, title: "Put the agents back in the island", run: () => act({ type: "hide" }) },
  ];
  // An arc over the top of the pet (screen angles 195°…345°).
  const angle = (i: number) => (195 + (150 / Math.max(1, items.length - 1)) * i) * (Math.PI / 180);
  return (
    <span className="pointer-events-none absolute top-1/2 left-1/2 z-20">
      {/* a faint orbit, so the buttons read as one ring around the pet */}
      <motion.span
        animate={{ scale: open ? 1 : 0.5, opacity: open ? 1 : 0 }}
        transition={spring}
        className="absolute rounded-full ring-1 ring-white/[0.07]"
        style={{ width: R * 2, height: R * 2, left: -R, top: -R, background: "radial-gradient(closest-side, rgb(255 255 255 / 0.035), transparent)" }}
      />
      {items.map((it, i) => {
        const a = angle(i);
        const Icon = it.icon;
        const grip = it.title === "Drag to move";
        return (
          <motion.button
            key={it.title}
            initial={false}
            animate={open ? { x: Math.cos(a) * R, y: Math.sin(a) * R, scale: 1, opacity: 1 } : { x: 0, y: 0, scale: 0.3, opacity: 0 }}
            transition={{ type: "spring", stiffness: 520, damping: 26, delay: open ? i * 0.04 : 0 }}
            whileHover={{ scale: 1.12 }}
            whileTap={{ scale: 0.9 }}
            onPointerDown={grip ? undefined : (e) => e.stopPropagation()}
            onClick={(e) => (e.stopPropagation(), it.run())}
            title={it.title}
            aria-label={it.title}
            className={cx(
              "absolute -top-[14px] -left-[14px] grid h-7 w-7 place-items-center rounded-full shadow-[0_8px_20px_-6px_rgba(0,0,0,0.8)] ring-1 ring-white/12 backdrop-blur-xl",
              grip ? "cursor-grab text-ink-3" : "text-ink-2 hover:text-ink",
            )}
            style={{ background: "radial-gradient(circle at 35% 30%, rgb(58 58 72 / 0.96), rgb(20 20 27 / 0.96))", pointerEvents: open ? "auto" : "none" }}
          >
            <Icon size={12} />
            {!!it.badge && <span className="absolute -top-1 -right-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-ink px-[3px] text-[8.5px] font-bold text-black">{it.badge}</span>}
          </motion.button>
        );
      })}
    </span>
  );
}

function DockPet({ a, hover, onHide, dragged, menu, menuOpen }: { a: DockAgent; hover: boolean; onHide: () => void; dragged: () => boolean; menu?: React.ReactNode; menuOpen?: boolean }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 30, transition: { duration: 0.35, ease: "easeIn" } }}
      transition={{ type: "spring", stiffness: 260, damping: 22 }}
      className="group/pet relative flex w-[130px] flex-col items-center"
    >
      <motion.div animate={{ y: menuOpen ? -34 : 0 }} transition={spring}>
        <AnimatePresence initial={false}>
          <Bubble key={`${a.state}-${a.ask?.id ?? ""}`} a={a} hover={hover} />
        </AnimatePresence>
      </motion.div>
      <button
        onClick={() => !dragged() && act({ type: "focus", id: a.id })}
        title={a.window ? `Open ${a.name}` : `${a.name} in the island`}
        className={cx("relative grid place-items-center", a.state === "waiting" && "dock-hop", a.state === "done" && "dock-cheer")}
      >
        <AgentAvatar pet={a.pet} color={a.color} state={a.state} size={46} still={false} activity={a.activity} failed={a.failed} glow simple={a.simple} />
        {menu}
        {/* Hide just this pet (until its session ends): a small badge on the pet (the ring has it for the last pet). */}
        {!menu && <span
          role="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onHide();
          }}
          title={`Hide ${a.name}'s pet`}
          className="absolute -top-0.5 -left-3 grid h-[18px] w-[18px] scale-75 place-items-center rounded-full bg-[#141419] text-ink-3 opacity-0 shadow-[0_2px_6px_rgba(0,0,0,0.5)] ring-1 ring-white/12 transition-[opacity,transform] duration-150 group-hover/pet:scale-100 group-hover/pet:opacity-100 hover:text-ink"
        >
          <EyeOff size={10} />
        </span>}
      </button>
      {/* soft shadow on the "floor" */}
      <span className="mt-0.5 h-1.5 w-12 rounded-[50%] bg-black/45 blur-[2px]" />
    </motion.div>
  );
}

export function AgentDockApp() {
  const [all, setAgents] = useState<DockAgent[]>([]);
  const [hover, setHover] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [menuOpen, setMenuOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // A pet hidden from the dock comes back with its next session (ids that went away are forgotten).
  useEffect(() => {
    setHidden((h) => {
      const live = new Set(all.map((a) => a.id));
      const next = new Set([...h].filter((id) => live.has(id)));
      return next.size === h.size ? h : next;
    });
  }, [all]);
  // A hidden pet always comes back when its agent needs you.
  const agents = all.filter((a) => !hidden.has(a.id) || a.state === "waiting");
  const hiddenCount = all.length - agents.length;

  // Drag anywhere on the pets to move them; a small move past the threshold hands the drag to
  // Windows (smooth, and it works across monitors). A drag never counts as a click.
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const wasDragged = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    drag.current = { x: e.screenX, y: e.screenY, moved: false };
    wasDragged.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.moved || !(e.buttons & 1)) return;
    if (Math.hypot(e.screenX - d.x, e.screenY - d.y) > 5) {
      d.moved = true;
      wasDragged.current = true;
      void getCurrentWindow().startDragging().catch(() => {});
    }
  };
  const onPointerUp = () => {
    drag.current = null;
    // Let the click handler see that this was a drag, then reset.
    setTimeout(() => (wasDragged.current = false), 0);
  };

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    const offs = [listen<DockAgent[]>("dock://state", (e) => setAgents(e.payload)), listen<boolean>("buddy://hover", (e) => setHover(e.payload))];
    // Ask the island for the current state (it may have started before us).
    void emitTo("main", "dock://hello", null).catch(() => {});
    return () => offs.forEach((p) => void p.then((u) => u()));
  }, []);

  // Only the pets' area takes the mouse; the rest of the window clicks through.
  useLayoutEffect(() => {
    const report = () => {
      const el = ref.current;
      if (!el || (!agents.length && !hiddenCount)) return void api.setHitRect(null);
      const r = el.getBoundingClientRect();
      void api.setHitRect({ x: r.left, y: r.top, w: r.width, h: r.height });
    };
    report();
    const ro = new ResizeObserver(report);
    if (ref.current) ro.observe(ref.current);
    const t = setTimeout(report, 450);
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, [agents, hiddenCount]);

  return (
    <div className="flex h-screen w-screen items-end justify-end overflow-hidden px-2 pb-1 select-none">
      <Tooltips />
      <div
        ref={ref}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerEnter={() => setMenuOpen(true)}
        onPointerLeave={() => setMenuOpen(false)}
        className="group flex cursor-grab flex-col items-end gap-1 active:cursor-grabbing"
      >
        {/* Hover toolbar: sits above the bubbles (never over them) and fades in. */}
        <div className="flex items-end gap-1">
          <AnimatePresence initial={false} mode="popLayout">
            {agents.map((a, i) => (
              <DockPet
                key={a.id}
                a={a}
                hover={hover}
                dragged={() => wasDragged.current}
                onHide={() => setHidden((h) => new Set(h).add(a.id))}
                menuOpen={menuOpen && i === agents.length - 1}
                menu={
                  i === agents.length - 1 ? (
                    <RadialMenu open={menuOpen} name={a.name} hiddenCount={hiddenCount} onShowHidden={() => setHidden(new Set())} onHide={() => setHidden((h) => new Set(h).add(a.id))} />
                  ) : undefined
                }
              />
            ))}
          </AnimatePresence>
          {/* Every pet hidden: a small pill to bring them back. */}
          {!agents.length && hiddenCount > 0 && (
            <motion.button
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              whileTap={{ scale: 0.95 }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setHidden(new Set())}
              className="mb-1 flex h-8 items-center gap-1.5 rounded-full px-3 text-[11px] font-medium text-ink-2 shadow-[0_8px_20px_-6px_rgba(0,0,0,0.8)] ring-1 ring-white/12 backdrop-blur-xl hover:text-ink"
              style={{ background: "radial-gradient(circle at 35% 30%, rgb(58 58 72 / 0.96), rgb(20 20 27 / 0.96))" }}
            >
              <Eye size={12} /> Show {hiddenCount} hidden pet{hiddenCount > 1 ? "s" : ""}
            </motion.button>
          )}
        </div>
      </div>
    </div>
  );
}

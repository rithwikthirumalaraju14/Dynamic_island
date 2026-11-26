/** The pieces of the pretend Windows desktop the story plays out on. */
import { Minus, Square, X } from "lucide-react";
import { forwardRef, useLayoutEffect, useMemo, type HTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { gsap } from "./motion";
import { cx } from "./ui";

/** A Windows 11 style app window: dark, rounded, with the usual three buttons. */
export const Win = forwardRef<HTMLDivElement, { title: string; icon?: ReactNode; className?: string; children: ReactNode; tone?: string } & Omit<HTMLAttributes<HTMLDivElement>, "title">>(function Win(
  { title, icon, className, children, tone = "#1a1a22", ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      {...rest}
      className={cx("absolute overflow-hidden rounded-[12px] shadow-[0_40px_90px_-30px_rgb(0_0_0/0.95),0_0_0_1px_rgb(255_255_255/0.09)] will-change-transform", className)}
      style={{ background: tone }}
    >
      <div className="flex h-9 items-center gap-2.5 border-b border-white/[0.06] pl-3.5 text-[12px] text-ink-3">
        {icon}
        <span className="flex-1 truncate">{title}</span>
        <span className="flex h-full items-center text-ink-3">
          <span className="grid h-full w-10 place-items-center">
            <Minus size={13} />
          </span>
          <span className="grid h-full w-10 place-items-center">
            <Square size={10} />
          </span>
          <span className="grid h-full w-10 place-items-center">
            <X size={13} />
          </span>
        </span>
      </div>
      {children}
    </div>
  );
});

/** The Windows arrow cursor, animated by the story. */
export const Cursor = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function Cursor({ className, ...rest }, ref) {
  return (
    <div ref={ref} {...rest} aria-hidden className={cx("pointer-events-none absolute top-0 left-0 z-[60] will-change-transform", className)}>
      <svg width="22" height="28" viewBox="0 0 22 28" className="drop-shadow-[0_4px_8px_rgb(0_0_0/0.6)]">
        <path d="M2 2 L2 23 L7.5 17.8 L11 26 L14.5 24.5 L11.2 16.6 L18.5 16.6 Z" fill="#fff" stroke="#000" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
      <span data-click className="absolute top-0 left-0 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/70 opacity-0" />
    </div>
  );
});

/** A keyboard key, for "Ctrl + C" moments. */
export function Key({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "inline-grid h-12 min-w-12 place-items-center rounded-[10px] bg-gradient-to-b from-[#2b2b35] to-[#1b1b22] px-3 font-sans text-[15px] font-semibold text-ink shadow-[0_4px_0_#0d0d12,0_10px_24px_-8px_rgb(0_0_0/0.9),inset_0_1px_0_rgb(255_255_255/0.12)]",
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * Draws its children above the live notch. The notch frame is a fixed layer at the page's top, and
 * anything inside the pinned stage sits beneath it whatever its z-index, so things that must pass
 * over the notch (the cursor, a dragged file) live in a viewport-sized layer of their own whose
 * origin follows the stage. Children are positioned exactly as they would be inside the stage.
 */
export function Overlay({ id, stage, children }: { id: string; stage: () => HTMLElement | null; children: ReactNode }) {
  // Made while rendering so the children exist in the same commit as the stage, and attached in a
  // layout effect, which runs before the chapter's own (that's where its timeline looks them up).
  const layer = useMemo(() => {
    const el = document.createElement("div");
    el.dataset.flyLayer = id;
    el.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:60;pointer-events:none";
    return el;
  }, [id]);
  useLayoutEffect(() => {
    document.body.appendChild(layer);
    const sync = () => {
      const r = stage()?.getBoundingClientRect();
      if (r) layer.style.transform = `translate(${r.left}px,${r.top}px)`;
    };
    sync();
    gsap.ticker.add(sync);
    return () => {
      gsap.ticker.remove(sync);
      layer.remove();
    };
  }, [layer]);
  return createPortal(children, layer);
}

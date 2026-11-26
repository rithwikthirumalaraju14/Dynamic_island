/**
 * One tooltip for the whole island, in place of Windows' white ones. Anything with a `title`
 * gets it: on hover the title is moved aside (so Windows doesn't draw its own) and put back when
 * the cursor leaves, so `[title=…]` selectors (the tutorial uses some) keep working.
 * "Settings (Ctrl+,)" shows the shortcut as key caps.
 */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const DELAY = 450;
/** Moving from one hint straight to the next shows it at once. */
const WARM_MS = 400;
const GAP = 8;
const EDGE = 6;

interface Tip {
  text: string;
  keys: string[];
  rect: DOMRect;
}

/** "Settings (Ctrl+,)" → label "Settings", keys ["Ctrl", ","]. Plain text otherwise. */
function parse(title: string): { text: string; keys: string[] } {
  const m = title.match(/^(.*\S)\s+\(([^()]+)\)$/);
  if (m && /^(Ctrl|Alt|Shift|Win|Esc|Enter|Space|Tab|[A-Z0-9,./?[\]←→↑↓-])(\+.+)?$/i.test(m[2]) && m[2].length <= 16) {
    return { text: m[1], keys: m[2].split("+").map((k) => k.trim()).filter(Boolean) };
  }
  return { text: title, keys: [] };
}

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number; above: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let el: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastHidden = 0;
    // A hovered button whose hint changes (Pause → Play) gets its title back from React: take it
    // over again, and update the tooltip if it's showing.
    const watch = new MutationObserver(() => {
      const title = el?.getAttribute("title");
      if (!el || title === null || title === undefined) return;
      el.dataset.tip = title;
      el.removeAttribute("title");
      setTip((t) => (t ? { ...parse(title), rect: el!.getBoundingClientRect() } : t));
    });

    const restore = () => {
      if (el?.dataset.tip !== undefined) {
        el.setAttribute("title", el.dataset.tip);
        delete el.dataset.tip;
      }
    };
    const hide = () => {
      clearTimeout(timer);
      watch.disconnect();
      restore();
      if (el) lastHidden = Date.now();
      el = null;
      setTip(null);
    };
    const show = () => {
      if (!el?.isConnected || el.dataset.tip === undefined) return;
      const { text, keys } = parse(el.dataset.tip);
      if (text) setTip({ text, keys, rect: el.getBoundingClientRect() });
    };

    const over = (e: PointerEvent) => {
      const target = (e.target as Element | null)?.closest?.<HTMLElement>("[title]");
      if (!target || target === el) return;
      if (target.closest("svg") && target.tagName !== "svg") return;
      hide();
      const title = target.getAttribute("title") ?? "";
      if (!title.trim()) return;
      el = target;
      el.dataset.tip = title;
      el.removeAttribute("title");
      watch.observe(el, { attributes: true, attributeFilter: ["title"] });
      // Keep an accessible name for icon-only buttons once the title is gone.
      if (!el.hasAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", title);
      timer = setTimeout(show, Date.now() - lastHidden < WARM_MS ? 0 : DELAY);
    };
    const out = (e: PointerEvent) => {
      if (el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) hide();
    };

    document.addEventListener("pointerover", over, true);
    document.addEventListener("pointerout", out, true);
    // Clicking, scrolling or typing hides the tooltip but keeps hold of the hint until the cursor
    // leaves; handing it back now would let Windows show its own while the cursor rests there.
    const dismiss = () => {
      clearTimeout(timer);
      setTip(null);
    };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("wheel", dismiss, { capture: true, passive: true });
    document.addEventListener("keydown", dismiss, true);
    window.addEventListener("blur", hide);
    return () => {
      hide();
      document.removeEventListener("pointerover", over, true);
      document.removeEventListener("pointerout", out, true);
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("wheel", dismiss, true);
      document.removeEventListener("keydown", dismiss, true);
      window.removeEventListener("blur", hide);
    };
  }, []);

  // Below the thing, centred; above it when there's no room; always inside the window.
  useLayoutEffect(() => {
    if (!tip || !box.current) return setPos(null);
    const { width: w, height: h } = box.current.getBoundingClientRect();
    const r = tip.rect;
    const above = r.bottom + GAP + h > window.innerHeight - EDGE && r.top - GAP - h > EDGE;
    const x = Math.min(window.innerWidth - EDGE - w, Math.max(EDGE, r.left + r.width / 2 - w / 2));
    setPos({ x, y: above ? r.top - GAP - h : r.bottom + GAP, above });
  }, [tip]);

  return (
    <AnimatePresence>
      {tip && (
        <motion.div
          ref={box}
          key={`${tip.text}${tip.rect.left}${tip.rect.top}`}
          role="tooltip"
          initial={{ opacity: 0, scale: 0.96, y: pos?.above ? 3 : -3 }}
          animate={pos ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={{ duration: 0.14, ease: [0.25, 1, 0.5, 1] }}
          className="pointer-events-none fixed z-[200] flex max-w-[260px] items-center gap-2 rounded-[9px] px-2.5 py-[5px] text-[11.5px] leading-snug font-medium text-ink"
          style={{
            left: pos?.x ?? -9999,
            top: pos?.y ?? -9999,
            background: "linear-gradient(180deg, #24242c, #1b1b22)",
            boxShadow: "0 10px 28px -6px rgb(0 0 0 / 0.75), inset 0 1px 0 rgb(255 255 255 / 0.07), 0 0 0 1px rgb(255 255 255 / 0.08)",
          }}
        >
          <span>{tip.text}</span>
          {tip.keys.length > 0 && (
            <span className="flex shrink-0 items-center gap-0.5">
              {tip.keys.map((k, i) => (
                <kbd key={i} className="grid h-[17px] min-w-[17px] place-items-center rounded-[5px] bg-white/[0.09] px-1 font-sans text-[10.5px] font-semibold text-ink-2 ring-1 ring-white/[0.08]">
                  {k}
                </kbd>
              ))}
            </span>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

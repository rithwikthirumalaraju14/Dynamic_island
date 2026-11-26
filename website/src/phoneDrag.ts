/**
 * Drag and drop on a phone: a finger presses an item, a copy of it lifts and travels to the notch
 * (or from the notch to a spot on the page), then drops. Everything is measured every frame, so it
 * stays on target while the page scrolls under it. Used by the chapters' phone films.
 */
import { gsap } from "./motion";

type TL = gsap.core.Timeline;
/** An element on the page, or the notch at the top of the screen. */
type Spot = () => Element | "notch" | undefined;

let layer: HTMLDivElement | null = null;
function parts() {
  if (!layer) {
    layer = document.createElement("div");
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:60;overflow:hidden";
    const ghost = document.createElement("div");
    ghost.style.cssText = "position:absolute;left:0;top:0;opacity:0;will-change:transform;filter:drop-shadow(0 18px 30px rgb(0 0 0 / 0.65))";
    const finger = document.createElement("div");
    finger.style.cssText =
      "position:absolute;left:0;top:0;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;background:rgb(255 255 255 / 0.28);box-shadow:0 0 0 2px rgb(255 255 255 / 0.75),0 8px 22px rgb(0 0 0 / 0.5);opacity:0;will-change:transform";
    layer.append(ghost, finger);
    document.body.appendChild(layer);
  }
  return { ghost: layer.children[0] as HTMLElement, finger: layer.children[1] as HTMLElement };
}

function point(spot: Element | "notch" | undefined) {
  if (!spot) return null;
  if (spot === "notch") return { x: window.innerWidth / 2, y: 20 };
  const r = spot.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * Adds a drag to `tl`: from `from` to `to`, showing a copy of `look` (defaults to `from`).
 * `finger: false` makes it a throw (the item flies by itself, like album art going to the notch).
 */
export function phoneDrag(tl: TL, from: Spot, to: Spot, opts: { look?: () => Element | undefined; finger?: boolean; duration?: number } = {}) {
  const { finger: withFinger = true, duration = 1.1 } = opts;
  const { ghost, finger } = parts();
  const at = { p: 0 };
  let a: { x: number; y: number } | null = null;
  const place = (x: number, y: number, k: number) => {
    // The copy shrinks as it heads into the notch, and grows back coming out of it.
    const intoNotch = to() === "notch", outOfNotch = from() === "notch";
    const s = intoNotch ? 1 - 0.55 * k : outOfNotch ? 0.45 + 0.55 * k : 1;
    gsap.set(ghost, { x, y, xPercent: -50, yPercent: -50, scale: s * 1.04, rotate: -3 * Math.sin(Math.PI * k) });
    if (withFinger) gsap.set(finger, { x, y });
  };
  tl.call(() => {
    const look = (opts.look ?? from)();
    const src = look && look !== "notch" ? look : null;
    ghost.replaceChildren();
    if (src) {
      const copy = src.cloneNode(true) as HTMLElement;
      copy.style.width = `${src.getBoundingClientRect().width}px`;
      copy.style.margin = "0";
      ghost.appendChild(copy);
    }
    a = point(from());
    if (a) place(a.x, a.y, 0);
    gsap.set(finger, { opacity: 0, scale: 1.4 });
    gsap.set(ghost, { opacity: 0 });
  });
  // press and lift
  if (withFinger) {
    tl.to(finger, { opacity: 1, scale: 1, duration: 0.25, ease: "power2.out" });
    tl.to(finger, { scale: 0.82, duration: 0.12 });
  }
  tl.to(ghost, { opacity: 1, duration: 0.18 }, withFinger ? "<" : undefined);
  // travel: measured every frame, so scrolling can't throw it off
  tl.fromTo(
    at,
    { p: 0 },
    {
      p: 1,
      duration,
      ease: "power1.inOut",
      onUpdate: () => {
        const s = point(from()) ?? a, e = point(to());
        if (!s || !e) return;
        const k = at.p;
        // a gentle arc rather than a straight line
        place(s.x + (e.x - s.x) * k, s.y + (e.y - s.y) * k - Math.sin(Math.PI * k) * 40, k);
      },
    },
  );
  // drop
  tl.to(ghost, { opacity: 0, scale: "-=0.3", duration: 0.25, ease: "power2.in" });
  if (withFinger) tl.to(finger, { opacity: 0, scale: 1.3, duration: 0.25 }, "<0.05");
}

/** Hide the drag pieces (when a film pauses mid-drag). */
export function hidePhoneDrag() {
  if (!layer) return;
  gsap.set(layer.children, { opacity: 0 });
}

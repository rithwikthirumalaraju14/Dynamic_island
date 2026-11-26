/** GSAP, its plugins and smooth scrolling, set up once for the whole site. */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { TextPlugin } from "gsap/TextPlugin";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import { useGSAP } from "@gsap/react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

gsap.registerPlugin(ScrollTrigger, SplitText, TextPlugin, MotionPathPlugin, ScrambleTextPlugin, useGSAP);

export { gsap, ScrollTrigger, SplitText, useGSAP };

/** The full experience (live notch, pinned scenes): a wide screen with a mouse and motion allowed. */
export const DESKTOP = "(min-width: 1024px) and (pointer: fine) and (prefers-reduced-motion: no-preference)";
/** Everything else: phones, tablets, touch screens, people who asked for less motion. */
export const COMPACT = "(max-width: 1023px), (pointer: coarse), (prefers-reduced-motion: reduce)";

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Scrolling glides instead of jumping. Off for people who asked for less motion. */
export function startSmoothScroll() {
  if (reducedMotion()) return () => {};
  const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 1, anchors: { offset: -20 } });
  lenis.on("scroll", ScrollTrigger.update);
  const raf = (t: number) => lenis.raf(t * 1000);
  gsap.ticker.add(raf);
  gsap.ticker.lagSmoothing(0);
  return () => {
    gsap.ticker.remove(raf);
    lenis.destroy();
  };
}

/**
 * Where the notch sits, relative to an element (for things that fly into it): the top centre of
 * the window, just below the edge.
 */
export function notchPoint(from: Element) {
  const r = from.getBoundingClientRect();
  return { x: window.innerWidth / 2 - r.left, y: 20 - r.top };
}

/**
 * While `el` is in the middle of the screen it owns the notch (see notch.ts). For a pinned
 * section pass the pin spacer, so the whole pinned stretch counts.
 */
export function ownWhileCentered(el: Element, id: string, onOwn: (id: string) => void) {
  // A pinned section keeps the notch until its pin ends, so its last scene gets shown.
  const pinned = el.classList.contains("pin-spacer");
  return ScrollTrigger.create({ trigger: el, start: "top 55%", end: pinned ? "bottom bottom" : "bottom 55%", onToggle: (s) => s.isActive && onOwn(id) });
}

/** A timeline callback that only fires scrolling forward (adding a clip shouldn't repeat going back). */
export function forward(tl: gsap.core.Timeline, fn: () => void, at?: string | number) {
  tl.call(() => ((tl.scrollTrigger?.direction ?? 1) > 0 ? fn() : undefined), undefined, at);
}

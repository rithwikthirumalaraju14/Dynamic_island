/** Ways for a "your turn" step to notice that the user did the thing. Each returns an unsubscribe. */
import type { StoreApi, UseBoundStore } from "zustand";
import { bus, type BusEvents } from "../lib/bus";
import { findTarget } from "./find";

type Watch = (done: () => void) => () => void;

/** The value picked from a store changed (optionally: and `when` says it's the change we want). */
export const onChange =
  <S,>(store: UseBoundStore<StoreApi<S>>, pick: (s: S) => unknown, when?: (now: unknown, before: unknown) => boolean): Watch =>
  (done) =>
    store.subscribe((s, p) => {
      const a = pick(s);
      const b = pick(p);
      if (a !== b && (!when || when(a, b))) done();
    });

/** The list/number picked from a store grew. */
export const onGrow = <S,>(store: UseBoundStore<StoreApi<S>>, pick: (s: S) => number): Watch => onChange(store, pick, (a, b) => (a as number) > (b as number));

export const onBus =
  <K extends keyof BusEvents>(event: K): Watch =>
  (done) =>
    bus.on(event, () => done());

/** A target appears (a panel opens, a form shows up). */
export const onAppear =
  (spec: string): Watch =>
  (done) => {
    const id = setInterval(() => findTarget(spec) && (clearInterval(id), done()), 150);
    return () => clearInterval(id);
  };

/** A target goes away (a panel closes). */
export const onGone =
  (spec: string): Watch =>
  (done) => {
    let seen = false;
    const id = setInterval(() => {
      const here = !!findTarget(spec);
      if (here) seen = true;
      else if (seen) (clearInterval(id), done());
    }, 150);
    return () => clearInterval(id);
  };

/** Any key press (optionally a specific one). */
export const onKey =
  (test: (e: KeyboardEvent) => boolean): Watch =>
  (done) => {
    const h = (e: KeyboardEvent) => test(e) && done();
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  };

/** A click on (or inside) a target. */
export const onClickOn =
  (spec: string): Watch =>
  (done) => {
    const h = (e: MouseEvent) => {
      const el = findTarget(spec);
      if (el && e.target instanceof Node && el.contains(e.target)) done();
    };
    window.addEventListener("click", h, true);
    return () => window.removeEventListener("click", h, true);
  };

/** Focus lands in a text field inside the tab. */
export const onFieldFocus: Watch = (done) => {
  const h = (e: FocusEvent) => e.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && done();
  window.addEventListener("focusin", h);
  return () => window.removeEventListener("focusin", h);
};

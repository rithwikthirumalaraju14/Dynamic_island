/**
 * The welcome screen. A small island boots in the middle of a dark screen (the cat blinks,
 * "hello" cycles through languages, the name resolves out of noise) while the real notch loads;
 * then the island grows, says welcome, and flies up to the top of the screen where it becomes
 * the notch. Click or press any key to skip. Shorter on a second visit in the same session.
 */
import { useEffect, useRef, useState } from "react";
import { PetSvg } from "@app/pet/PetSvg";
import { paletteOf } from "@app/pet/palettes";
import { gsap, reducedMotion, ScrollTrigger, useGSAP } from "./motion";
import { liveNotch, useNotch } from "./notch";

const HELLOS = ["Hello", "Namaste", "Hola", "Bonjour", "Ciao", "Olá", "Hallo", "Hello"];
const SEEN = "island:welcomed";

export function Welcome() {
  const root = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);
  const [hello, setHello] = useState(0);
  const repeat = (() => {
    try {
      return sessionStorage.getItem(SEEN) === "1";
    } catch {
      return false;
    }
  })();

  // Lock scrolling while it shows.
  useEffect(() => {
    document.documentElement.style.overflow = gone ? "" : "hidden";
    return () => void (document.documentElement.style.overflow = "");
  }, [gone]);

  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const finish = () => {
        try {
          sessionStorage.setItem(SEEN, "1");
        } catch {}
        setGone(true);
        useNotch.setState({ entered: true });
        requestAnimationFrame(() => ScrollTrigger.refresh());
      };
      if (reducedMotion()) {
        gsap.to(root.current, { opacity: 0, duration: 0.4, delay: 0.6, onComplete: finish });
        return;
      }

      // 1 · boot
      const boot = gsap.timeline({ defaults: { ease: "expo.out" } });
      boot
        .fromTo(q("[data-pill]"), { width: 14, height: 14, borderRadius: 7, opacity: 0 }, { opacity: 1, duration: 0.3 })
        .to(q("[data-pill]"), { width: 220, height: 44, borderRadius: 22, duration: 0.9 })
        .from(q("[data-pet]"), { x: -20, opacity: 0, duration: 0.6 }, "-=0.45")
        .from(q("[data-hello]"), { opacity: 0, duration: 0.4 }, "<0.1")
        .to(q("[data-name]"), { duration: 1.1, scrambleText: { text: "My Island", chars: "upperAndLowerCase", speed: 0.6, revealDelay: 0.25 }, ease: "none" }, "<")
        .from(q("[data-by]"), { opacity: 0, y: 8, duration: 0.6 }, "-=0.4");
      if (!repeat) {
        let i = 0;
        const t = setInterval(() => setHello(++i % HELLOS.length), 260);
        boot.call(() => clearInterval(t), undefined, 2.2);
      }

      // 2 · wait for the real notch (or give up after a few seconds), then hand over
      const minMs = repeat ? 900 : 2500;
      const started = performance.now();
      const handOver = () => {
        const out = gsap.timeline({ defaults: { ease: "expo.inOut" }, onComplete: finish });
        out
          .to(q("[data-hello], [data-pet]"), { opacity: 0, duration: 0.25, ease: "power2.out" })
          .to(q("[data-pill]"), { width: Math.min(420, window.innerWidth * 0.88), height: 96, borderRadius: 34, duration: 0.6 })
          .fromTo(q("[data-welcome]"), { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.4, ease: "power2.out" }, "-=0.2")
          .to(q("[data-welcome]"), { opacity: 0, duration: 0.25, ease: "power2.in" }, "+=0.55")
          .to(q("[data-name], [data-by], [data-bar]"), { opacity: 0, y: 20, duration: 0.45 }, "<")
          // fly up and become the notch
          .to(q("[data-pill]"), { width: 196, height: 36, borderRadius: "0 0 18px 18px", top: 0, yPercent: 0, duration: 0.9 })
          .to(q("[data-veil]"), { opacity: 0, duration: 0.7, ease: "power2.inOut" }, "-=0.45")
          .to(q("[data-pill]"), { opacity: 0, duration: 0.35, ease: "power1.in" }, "-=0.2");
      };
      const wait = () => {
        const ready = useNotch.getState().warmed || !liveNotch();
        const waited = performance.now() - started;
        gsap.to(q("[data-bar-fill]"), { scaleX: Math.min(1, waited / minMs) * (ready ? 1 : 0.85), duration: 0.3, ease: "none" });
        if ((ready && waited >= minMs) || waited > 9000) handOver();
        else setTimeout(wait, 120);
      };
      wait();

      const skip = () => {
        gsap.killTweensOf(q("*"));
        gsap.to(root.current, { opacity: 0, duration: 0.35, onComplete: finish });
      };
      window.addEventListener("keydown", skip, { once: true });
      root.current?.addEventListener("click", skip, { once: true });
      return () => window.removeEventListener("keydown", skip);
    },
    { scope: root },
  );

  if (gone) return null;
  return (
    <div ref={root} className="fixed inset-0 z-[70] cursor-pointer select-none" aria-label="Welcome to My Island" role="dialog">
      <div data-veil className="absolute inset-0 bg-[#050507]">
        <div className="aurora opacity-50" aria-hidden>
          <span className="a1" />
        </div>
      </div>
      <div data-pill className="absolute top-[42%] left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-3 overflow-hidden bg-black shadow-[0_30px_80px_-20px_rgb(139_123_255/0.55),inset_0_1px_0_rgb(255_255_255/0.08),0_0_0_1px_rgb(255_255_255/0.08)]" style={{ width: 14, height: 14 }}>
        <span data-pet className="h-8 w-9 shrink-0">
          <PetSvg kind="cat" pose="happy" palette={paletteOf("cat", "ginger")} accessory="none" variant="head" />
        </span>
        <span data-hello className="w-[92px] text-[15px] font-semibold whitespace-nowrap text-ink">
          {HELLOS[hello]}
        </span>
        <span data-welcome className="pointer-events-none absolute inset-0 grid place-items-center text-center opacity-0">
          <span>
            <span className="block font-display text-[22px] font-semibold tracking-tight">Welcome to your island</span>
            <span className="block text-[13px] text-ink-3">It lives up there now ↑</span>
          </span>
        </span>
      </div>
      <div className="absolute top-[calc(42%+56px)] left-1/2 -translate-x-1/2 text-center">
        <div data-name className="font-display text-[38px] leading-tight font-semibold tracking-[-0.03em] text-ink">
          &nbsp;
        </div>
        <div data-by className="mt-1 text-[13px] text-ink-3">
          Powered by The Grandeur Studio
        </div>
      </div>
      <div data-bar className="absolute bottom-14 left-1/2 h-px w-40 -translate-x-1/2 overflow-hidden bg-white/10">
        <div data-bar-fill className="h-full origin-left scale-x-0 bg-white/70" />
      </div>
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 text-[12px] text-ink-4">
        <span className="pointer-coarse:hidden">Click or press any key to skip</span>
        <span className="hidden pointer-coarse:inline">Tap to skip</span>
      </div>
    </div>
  );
}

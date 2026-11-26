import { ArrowDown } from "lucide-react";
import { useEffect, useRef } from "react";
import { gsap, SplitText, useGSAP } from "../motion";
import { canDemo, claim, own, useNotch } from "../notch";
import { ownWhileCentered } from "../motion";
import { DownloadButton, Serif } from "../ui";
import { DownloadCount } from "../downloads";

/**
 * The opening: a big black island appears in the middle of the screen, then shrinks and flies
 * up into the notch (where the real one takes over) while the headline rises letter by letter.
 * Scrolling away lifts and blurs it.
 */
export function Hero() {
  const live = canDemo();
  const root = useRef<HTMLElement>(null);
  const introRef = useRef<gsap.core.Timeline | null>(null);
  const entered = useNotch((s) => s.entered);
  useEffect(() => {
    if (entered) introRef.current?.play();
  }, [entered]);

  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      claim("hero", "idle");
      ownWhileCentered(root.current!, "hero", own);
      // The heading keeps its words for screen readers (the letters are split up for the animation).
      q("[data-h1]")[0]?.setAttribute("aria-label", "The notch your PC never had.");
      const split = SplitText.create(q("[data-l1]"), { type: "chars,words", mask: "chars", aria: "hidden" });
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // Plays once the welcome screen hands over (see the effect below).
      const intro = gsap.timeline({ defaults: { ease: "expo.out" }, paused: true });
      introRef.current = intro;
      intro
        .from(q("[data-badge]"), { opacity: 0, y: 16, duration: 0.8 }, 0)
        .from(split.chars, { yPercent: 120, rotate: 6, duration: 1.1, stagger: 0.022 }, "<0.1")
        // The gradient line moves as one piece (splitting it would break the gradient).
        .from(q("[data-l2]"), { yPercent: 105, duration: 1.2 }, "<0.35")
        .from(q("[data-sub]"), { opacity: 0, y: 20, filter: "blur(6px)", duration: 1 }, "<0.5")
        .from(q("[data-cta] > *"), { opacity: 0, y: 18, stagger: 0.08, duration: 0.8 }, "<0.2")
        .from(q("[data-scroll]"), { opacity: 0, duration: 1 }, "<0.4");

      // Scrolling away: the copy lifts, shrinks and blurs; the light drifts.
      gsap.to(q("[data-copy]"), { yPercent: -18, scale: 0.94, opacity: 0, ease: "none", scrollTrigger: { trigger: root.current, start: "top top", end: "bottom top", scrub: true } });
      gsap.to(q(".aurora"), { yPercent: 25, ease: "none", scrollTrigger: { trigger: root.current, start: "top top", end: "bottom top", scrub: true } });

      // The light leans toward the cursor.
      const move = (e: PointerEvent) => {
        const x = (e.clientX / window.innerWidth - 0.5) * 2;
        const y = (e.clientY / window.innerHeight - 0.5) * 2;
        gsap.to(q(".aurora .a1"), { x: x * 40, y: y * 30, duration: 1.6, ease: "power3.out", overwrite: "auto" });
        gsap.to(q(".aurora .a2"), { x: x * -60, y: y * 40, duration: 2, ease: "power3.out", overwrite: "auto" });
        gsap.to(q(".aurora .a3"), { x: x * 50, y: y * -40, duration: 2.2, ease: "power3.out", overwrite: "auto" });
      };
      if (!reduce) window.addEventListener("pointermove", move, { passive: true });
      return () => {
        window.removeEventListener("pointermove", move);
        split.revert();
      };
    },
    { scope: root },
  );

  return (
    <section ref={root} data-guide="That's my home up there, the notch. On your PC, rest the mouse on it and handy buttons pop out." data-guide-pose="happy" className="relative flex min-h-[100svh] flex-col items-center justify-center overflow-hidden px-6 pt-28 pb-20 text-center">
      <div className="aurora" aria-hidden>
        <span className="a1" />
        <span className="a2" />
        <span className="a3" />
      </div>
      <div className="screen-grid" aria-hidden />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />

      <div data-copy className="relative max-w-[1040px] will-change-transform">
        <div data-badge className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[13px] text-ink-2 backdrop-blur">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mint opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-mint" />
          </span>
          Free beta for Windows 10 and 11
        </div>

        <h1 data-h1 className="font-display text-[clamp(52px,9vw,124px)] leading-[0.92] font-semibold tracking-[-0.05em] text-balance">
          <span data-l1 className="block">The notch your PC</span>
          <span className="block overflow-hidden pb-[0.08em]">
            <span data-l2 className="text-gradient block">
              <Serif>never had.</Serif>
            </span>
          </span>
        </h1>

        <p data-sub className="mx-auto mt-7 max-w-[640px] text-[clamp(16px,1.6vw,19px)] leading-relaxed text-ink-2">
          Music, your day, everything you copy, your AI coding agents and a tiny pet, all living at the top of your screen.
          {live ? (
            <>
              {" "}
              <span className="text-ink">It's up there right now. Go on, try it.</span>
            </>
          ) : (
            <> Open this page on your Windows PC to try it live.</>
          )}
        </p>

        <div data-cta className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <DownloadButton />
          <a href="#scenes" className="inline-flex h-13 items-center gap-2 rounded-full px-6 text-[15px] font-medium text-ink-2 transition-colors hover:bg-white/[0.06] hover:text-ink">
            See it work <ArrowDown size={16} />
          </a>
        </div>
        <p data-cta className="mt-5 text-[13px] text-ink-3">
          <span>3 MB · No account · Free while in beta</span>
          <DownloadCount before=" · " className="text-ink-2" />
        </p>
      </div>

      <div data-scroll aria-hidden className="absolute bottom-6 left-1/2 flex [@media(max-height:1100px)]:hidden -translate-x-1/2 flex-col items-center gap-2 text-[12px] text-ink-4">
        Scroll
        <span className="block h-8 w-px animate-pulse bg-gradient-to-b from-white/50 to-transparent" />
      </div>
    </section>
  );
}

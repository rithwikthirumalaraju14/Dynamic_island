import { AnimatePresence, motion } from "motion/react";
import { Hand, Home, PawPrint } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ParticleGlyph } from "@app/pet/ParticleGlyph";
import { paletteOf } from "@app/pet/palettes";
import { PetSvg } from "@app/pet/PetSvg";
import { SPECIES } from "@app/pet/species";
import type { Food, Pose } from "@app/state/pet";
import type { PetKind } from "@app/state/settings";
import { canDemo, claim, own, send } from "../notch";
import { DESKTOP, gsap, ownWhileCentered, SplitText, useGSAP } from "../motion";
import { useSectionScene } from "../useSectionScene";
import { Kicker, Reveal, Serif, cx } from "../ui";

const PETS: { kind: PetKind; name: string; tint: string }[] = [
  { kind: "cat", name: "Tom", tint: "#f6a94f" },
  { kind: "dog", name: "Biscuit", tint: "#e9b46a" },
  { kind: "panda", name: "Bao", tint: "#c9c1ff" },
  { kind: "orb", name: "Nova", tint: "#8b7bff" },
];

/** Hearts (or stars) floating up from a pet. */
function Burst({ items }: { items: number[] }) {
  return (
    <AnimatePresence>
      {items.map((id, i) => (
        <motion.span
          key={id}
          initial={{ opacity: 0, y: 0, x: ((i % 3) - 1) * 18, scale: 0.5 }}
          animate={{ opacity: [0, 1, 0], y: -70 - (i % 3) * 12, scale: 1 }}
          transition={{ duration: 1.3, delay: (i % 3) * 0.08 }}
          className="pointer-events-none absolute top-6 left-1/2"
        >
          <ParticleGlyph kind="heart" size={18} />
        </motion.span>
      ))}
    </AnimatePresence>
  );
}

function PetCard({ kind, name, tint, chosen, onChoose }: { kind: PetKind; name: string; tint: string; chosen: boolean; onChoose: () => void }) {
  const [pose, setPose] = useState<Pose>("idle");
  const [food, setFood] = useState<Food>(SPECIES[kind].foods[0].id);
  const [hearts, setHearts] = useState<number[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const act = (p: Pose, ms: number) => {
    clearTimeout(timer.current);
    setPose(p);
    timer.current = setTimeout(() => setPose("idle"), ms);
  };
  const pet = () => {
    act("love", 1600);
    const now = Date.now();
    setHearts((h) => [...h.slice(-6), now, now + 1, now + 2]);
    setTimeout(() => setHearts((h) => h.filter((x) => x > now + 2)), 1500);
  };
  const meal = SPECIES[kind].foods[0];
  return (
    <motion.div
      onHoverStart={() => pose === "idle" && setPose("happy")}
      onHoverEnd={() => pose === "happy" && setPose("idle")}
      onClick={onChoose}
      whileHover={{ y: -6 }}
      transition={{ type: "spring", stiffness: 300, damping: 22 }}
      className={cx("glass relative cursor-pointer overflow-hidden rounded-[28px] p-5 transition-shadow", chosen && "shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.5),0_30px_60px_-30px_rgb(0_0_0/0.8)]")}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-2/3" style={{ background: `radial-gradient(70% 80% at 50% 0%, color-mix(in oklab, ${tint} 26%, transparent), transparent)` }} />
      <div className="relative mx-auto aspect-[17/15] w-full max-w-[170px]">
        <PetSvg kind={kind} pose={pose} palette={paletteOf(kind, "")} accessory="none" food={food} />
        <Burst items={hearts} />
      </div>
      <div className="relative mt-3 flex items-center justify-between gap-2">
        <div>
          <div className="font-display text-[18px] font-semibold">{name}</div>
          <div className="text-[13px] text-ink-3">{SPECIES[kind].label}</div>
        </div>
        <AnimatePresence>
          {chosen && (
            <motion.span initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-semibold whitespace-nowrap text-black max-sm:px-2 max-sm:text-[10.5px]">
              {canDemo() ? "In your notch" : "Your pick"}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <div className="relative mt-4 grid grid-cols-2 gap-2 max-sm:mt-3 max-sm:grid-cols-1 max-sm:gap-1.5" onClick={(e) => e.stopPropagation()}>
        <button onClick={pet} className="flex items-center justify-center gap-1.5 rounded-full bg-white/[0.07] py-2 text-[13px] font-medium text-ink-2 transition-colors hover:bg-white/[0.12] hover:text-ink">
          <Hand size={14} /> Pet
        </button>
        <button
          onClick={() => {
            setFood(meal.id);
            act("eat", 2200);
          }}
          className="flex items-center justify-center gap-1.5 rounded-full bg-white/[0.07] py-2 text-[13px] font-medium text-ink-2 transition-colors hover:bg-white/[0.12] hover:text-ink"
        >
          <meal.icon size={14} /> {SPECIES[kind].feedVerb}
        </button>
      </div>
    </motion.div>
  );
}

export function Pets() {
  const [chosen, setChosen] = useState<PetKind>("cat");
  const [out, setOut] = useState(false);
  const choose = (k: PetKind) => {
    setChosen(k);
    send({ type: "pet", kind: k });
  };
  const name = PETS.find((p) => p.kind === chosen)!.name;
  const ref = useSectionScene<HTMLElement>("pets", "idle");
  return (
    <section ref={ref} data-guide="" className="relative px-6 pt-4 pb-28">
      <div className="mx-auto max-w-[1180px]">
        <Reveal className="mx-auto max-w-[620px] text-center">
          <p className="text-[17px] leading-relaxed text-ink-2">
            Four to choose from. Pet one, feed it{canDemo() ? ", tap a card to put it in your notch" : ""}, then let it out to explore.
          </p>
        </Reveal>
        <div className="mt-14 grid grid-cols-2 gap-4 md:grid-cols-4">
          {PETS.map((p, i) => (
            <Reveal key={p.kind} delay={i * 0.07}>
              <PetCard {...p} chosen={chosen === p.kind} onChoose={() => choose(p.kind)} />
            </Reveal>
          ))}
        </div>
        <Reveal className="mt-10 flex justify-center">
          <motion.button
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => setOut((o) => !o)}
            className="inline-flex h-12 items-center gap-2.5 rounded-full border border-white/12 bg-white/[0.05] px-6 text-[15px] font-medium text-ink transition-colors hover:bg-white/[0.1]"
          >
            {out ? <Home size={17} /> : <PawPrint size={17} />}
            {out ? `Call ${name} home` : `Let ${name} out`}
          </motion.button>
        </Reveal>
      </div>
      <AnimatePresence>{out && <Roamer key={chosen} kind={chosen} name={name} onHome={() => setOut(false)} />}</AnimatePresence>
    </section>
  );
}

/**
 * The pet out of its notch: walks along the bottom of the window, stops to look around,
 * gets hearts when clicked and zoomies on a double-click. Like on the real desktop.
 */
function Roamer({ kind, name, onHome }: { kind: PetKind; name: string; onHome: () => void }) {
  const SIZE = 112;
  const box = useRef<HTMLDivElement>(null);
  const st = useRef({ x: 80, dir: 1, speed: 70, pauseUntil: 0, zoomUntil: 0 });
  const [pose, setPose] = useState<Pose>("walk");
  const [dir, setDir] = useState(1);
  const [hearts, setHearts] = useState<number[]>([]);
  const [bubble, setBubble] = useState<string | null>(`Hi! I'm ${name}`);

  useEffect(() => {
    const t = setTimeout(() => setBubble(null), 2600);
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = st.current;
      if (now > s.pauseUntil) {
        const fast = now < s.zoomUntil;
        s.x += s.dir * s.speed * (fast ? 4 : 1) * dt;
        const max = window.innerWidth - SIZE - 16;
        if (s.x > max || s.x < 16) {
          s.dir *= -1;
          s.x = Math.max(16, Math.min(max, s.x));
          setDir(s.dir);
        }
        // Now and then, stop and look around.
        if (!fast && Math.random() < dt * 0.18) {
          s.pauseUntil = now + 1800 + Math.random() * 1600;
          setPose(Math.random() < 0.5 ? "idle" : "curious");
          setTimeout(() => setPose("walk"), s.pauseUntil - now);
        }
      }
      if (box.current) box.current.style.transform = `translate3d(${s.x}px,0,0)`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, []);

  const click = () => {
    const now = Date.now();
    st.current.pauseUntil = performance.now() + 1500;
    setPose("love");
    setHearts((h) => [...h.slice(-6), now, now + 1, now + 2]);
    setTimeout(() => setPose("walk"), 1500);
  };
  const zoom = () => {
    st.current.zoomUntil = performance.now() + 1800;
    st.current.pauseUntil = 0;
    setPose("excited");
    setBubble("Zoomies!");
    setTimeout(() => (setPose("walk"), setBubble(null)), 1800);
  };

  return (
    <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} className="pointer-events-none fixed bottom-0 left-0 z-[45] w-full">
      <div ref={box} className="pointer-events-auto relative" style={{ width: SIZE, height: SIZE * 0.86 }}>
        <AnimatePresence>
          {bubble && (
            <motion.div initial={{ opacity: 0, scale: 0.6, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute bottom-[86%] left-[58%] rounded-2xl rounded-bl-[5px] bg-white px-2.5 py-1 text-[12.5px] font-semibold whitespace-nowrap text-[#1f1a26] shadow-lg">
              {bubble}
            </motion.div>
          )}
        </AnimatePresence>
        <button onClick={click} onDoubleClick={zoom} aria-label={`Pet ${name}`} className="block h-full w-full cursor-pointer" style={{ transform: `scaleX(${pose === "walk" || pose === "excited" ? dir : 1})` }}>
          <PetSvg kind={kind} pose={pose} palette={paletteOf(kind, "")} accessory="none" />
        </button>
        <Burst items={hearts} />
        <button onClick={onHome} className="absolute -top-2 -left-3 grid h-7 w-7 place-items-center rounded-full bg-[#0b0b10] text-white shadow-lg ring-1 ring-white/15" title={`Send ${name} home`}>
          <Home size={13} />
        </button>
      </div>
    </motion.div>
  );
}

/**
 * A pinned moment before the pet cards: the cat squeezes out from under the real notch (whose
 * own pet disappears at that instant), hangs on, drops, flips and lands with a squash.
 * Driven by scrolling, both ways.
 */
export function PetLeap() {
  const root = useRef<HTMLElement>(null);
  const [pose, setPose] = useState<Pose>("curious");
  const [hello, setHello] = useState(false);
  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const split = SplitText.create(q("[data-leap-title]"), { type: "words", mask: "words", aria: "none" });
      gsap.from(split.words, { yPercent: 115, duration: 1, stagger: 0.05, ease: "expo.out", scrollTrigger: { trigger: root.current, start: "top 35%", toggleActions: "play none none reverse" } });
      gsap.from(q("[data-leap-sub]"), { opacity: 0, y: 20, duration: 0.9, ease: "expo.out", scrollTrigger: { trigger: root.current, start: "top 55%" } });
      claim("leap", "idle");
      const mm = gsap.matchMedia();
      mm.add(DESKTOP, () => {
        const [pet] = q("[data-leaper]");
        const [glow] = q("[data-portal]");
        const [sub] = q("[data-leap-sub]");
        // Lands clear of the text: below the paragraph with room for its speech bubble, but still
        // on screen (the cat is 150px tall).
        const floor = () => {
          const h = root.current!.clientHeight;
          const below = sub.getBoundingClientRect().bottom - root.current!.getBoundingClientRect().top + 70;
          return Math.max(h * 0.6, Math.min(below, h - 165));
        };
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: root.current,
            start: "top top",
            end: "+=150%",
            pin: true,
            scrub: 0.7,
            invalidateOnRefresh: true,
            onUpdate: (st) => {
              const t = st.progress * tl.duration();
              claim("leap", t >= tl.labels.out ? "pet-out" : "idle");
              const landed = t >= tl.labels.land;
              setHello(landed);
              setPose(landed ? "happy" : t >= tl.labels.out ? "excited" : "curious");
            },
          },
        });
        // Hidden behind the notch at first (the notch sits above the page).
        tl.set(pet, { x: 0, y: -150, scale: 0.42, rotate: 0, transformOrigin: "50% 100%" })
          .to(glow, { opacity: 1, scale: 1, duration: 0.25 })
          // peeks out from underneath, looks around
          .to(pet, { y: -64, duration: 0.3, ease: "power2.out" })
          .to(pet, { rotate: -8, duration: 0.12, yoyo: true, repeat: 3, ease: "sine.inOut" })
          .addLabel("out")
          // pops out of the notch...
          .to(pet, { y: -24, scale: 0.55, duration: 0.18, ease: "power2.out" })
          .to(glow, { opacity: 0, duration: 0.3 }, "<")
          // ...and drops down the screen with a flip
          .to(pet, { y: () => floor(), duration: 0.7, ease: "power2.in" })
          .to(pet, { scale: 1, duration: 0.7, ease: "power1.in" }, "<")
          .to(pet, { rotate: 360, duration: 0.7, ease: "power1.inOut" }, "<")
          .set(pet, { rotate: 0 })
          .to(pet, { scaleY: 0.78, scaleX: 1.18, duration: 0.08 })
          .addLabel("land")
          .to(pet, { scaleY: 1, scaleX: 1, duration: 0.22, ease: "back.out(3)" })
          .to({}, { duration: 0.6 });
        ownWhileCentered(root.current!.parentElement!.classList.contains("pin-spacer") ? root.current!.parentElement! : root.current!, "leap", own);
      });
      return () => split.revert();
    },
    { scope: root },
  );
  return (
    <section ref={root} data-guide="" className="relative flex flex-col items-center overflow-hidden px-6 pt-24 pb-6 text-center lg:h-screen lg:min-h-screen lg:pt-[18vh] lg:pb-0">
      <div aria-hidden className="pointer-events-none absolute bottom-[-20%] left-1/2 h-[60vh] w-[70vw] -translate-x-1/2 rounded-full bg-amber/10 blur-[120px]" />
      {/* a warm light under the notch as the cat squeezes out */}
      <div data-portal aria-hidden className="pointer-events-none absolute top-0 left-1/2 h-44 w-[360px] -translate-x-1/2 -translate-y-1/2 scale-75 rounded-full opacity-0 blur-2xl" style={{ background: "radial-gradient(closest-side, rgb(255 201 74 / 0.55), transparent)" }} />
      <div className="relative z-10 max-w-[900px]">
        <Kicker color="var(--color-amber)">Your companion</Kicker>
        <h2 data-leap-title className="font-display text-[clamp(40px,6vw,84px)] leading-[0.98] font-semibold tracking-[-0.045em] text-balance">
          A tiny friend who <Serif>lives in your notch.</Serif>
        </h2>
        <p data-leap-sub className="mx-auto mt-6 max-w-[560px] text-[17px] leading-relaxed text-ink-2">
          It naps when you're away, dances when music plays and cheers when you finish a task. And sometimes it comes out to play.
        </p>
      </div>
      <div className="pointer-events-none absolute top-0 left-1/2 max-lg:hidden">
        <div data-leaper className="relative -ml-[85px] h-[150px] w-[170px] will-change-transform" style={{ transform: "translateY(-160px)" }}>
          <PetSvg kind="cat" pose={pose} palette={paletteOf("cat", "ginger")} accessory="none" />
          <AnimatePresence>
            {hello && (
              <motion.div initial={{ opacity: 0, scale: 0.5, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute bottom-[86%] left-[62%] rounded-2xl rounded-bl-[5px] bg-white px-3 py-1.5 text-[14px] font-semibold whitespace-nowrap text-[#1f1a26] shadow-lg">
                Hi! I'm Tom
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

/**
 * "Light by design" and "everything inside": tiles that tilt toward the cursor, light up along
 * their border, and each play a tiny loop of the feature. Feature tiles can open their tab in the
 * real notch above.
 */
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { ArrowUpRight, Check, Cloud, Cpu, Headphones, Laptop, Mouse, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { canDemo, send } from "../notch";
import { useGSAP, gsap } from "../motion";
import { useSectionScene } from "../useSectionScene";
import { Heading, Kicker, Reveal, Serif, cx } from "../ui";

/** A tile that tilts toward the cursor, with a light that follows it and a glowing edge. */
function Tile({ children, className, tone = "#8b7bff" }: { children: ReactNode; className?: string; tone?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [5, -5]), { stiffness: 180, damping: 18 });
  const ry = useSpring(useTransform(mx, [0, 1], [-6, 6]), { stiffness: 180, damping: 18 });
  return (
    <motion.div
      ref={ref}
      onPointerMove={(e) => {
        const r = ref.current!.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width);
        my.set((e.clientY - r.top) / r.height);
        ref.current!.style.setProperty("--mx", `${e.clientX - r.left}px`);
        ref.current!.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}
      onPointerLeave={() => (mx.set(0.5), my.set(0.5))}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900, ["--spot" as string]: tone }}
      className={cx("tile spotlight group relative overflow-hidden rounded-[28px] p-6", className)}
    >
      {children}
    </motion.div>
  );
}

function TryInNotch({ tab, label }: { tab: string; label: string }) {
  if (!canDemo()) return null;
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        send({ type: "open", tab });
        window.scrollBy({ top: 0 });
      }}
      className="relative z-10 mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1.5 text-[12.5px] font-medium text-ink-2 ring-1 ring-white/[0.08] transition-colors hover:bg-white hover:text-black"
    >
      {label} <ArrowUpRight size={13} />
    </button>
  );
}

function TileHead({ title, body }: { title: string; body: string }) {
  return (
    <div className="relative z-10">
      <div className="text-[19px] font-semibold tracking-tight">{title}</div>
      <p className="mt-1.5 max-w-[340px] text-[14.5px] leading-relaxed text-ink-2">{body}</p>
    </div>
  );
}

/** Runs `step` every `ms` while the element is on screen. */
function useLoop(ms: number, step: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const fn = useRef(step);
  fn.current = step;
  useEffect(() => {
    let t: ReturnType<typeof setInterval> | undefined;
    const io = new IntersectionObserver(([e]) => {
      clearInterval(t);
      if (e.isIntersecting) t = setInterval(() => fn.current(), ms);
    });
    if (ref.current) io.observe(ref.current);
    return () => (io.disconnect(), clearInterval(t));
  }, [ms]);
  return ref;
}

// ───────────────────────── light by design ─────────────────────────

function InstallerViz() {
  const [p, setP] = useState(0);
  const ref = useLoop(60, () => setP((x) => (x >= 160 ? 0 : x + 1)));
  const pct = Math.min(100, p);
  return (
    <div ref={ref} className="relative mt-6 rounded-[16px] bg-black/30 p-4 ring-1 ring-white/[0.06]">
      <div className="flex items-center justify-between font-mono text-[12px] text-ink-3">
        <span>My-Island-Setup.exe</span>
        <span className="tabular-nums">{((pct / 100) * 3).toFixed(1)} / 3.0 MB</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-gradient-to-r from-violet to-pink" style={{ width: `${pct}%`, transition: "width 60ms linear" }} />
      </div>
      <div className="mt-3 h-5 text-[12.5px]">
        <AnimatePresence mode="wait">
          {pct >= 100 ? (
            <motion.span key="ok" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="inline-flex items-center gap-1.5 font-medium text-mint">
              <Check size={14} strokeWidth={3} /> Installed, no admin needed
            </motion.span>
          ) : (
            <motion.span key="dl" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-ink-3">
              Installing just for you…
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function PrivacyViz() {
  return (
    <div className="relative mt-6 flex h-[118px] items-center justify-between rounded-[16px] bg-black/30 px-6 ring-1 ring-white/[0.06]">
      <span className="grid h-14 w-14 place-items-center rounded-[14px] bg-white/[0.07] text-ink">
        <Laptop size={24} />
      </span>
      <div className="relative mx-4 h-px flex-1 border-t border-dashed border-white/20">
        {[0, 1, 2].map((i) => (
          <span key={i} className="packet absolute -top-[5px] h-2.5 w-2.5 rounded-full bg-mint shadow-[0_0_10px_#3fe0b0]" style={{ animationDelay: `${i * 0.6}s` }} />
        ))}
        <span className="absolute top-1/2 right-[18%] grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-bad/15 text-bad ring-1 ring-bad/40">
          <X size={14} strokeWidth={3} />
        </span>
      </div>
      <span className="grid h-14 w-14 place-items-center rounded-[14px] bg-white/[0.04] text-ink-4">
        <Cloud size={24} />
      </span>
    </div>
  );
}

function AutoHideViz() {
  return (
    <div className="relative mt-6 h-[118px] overflow-hidden rounded-[16px] bg-[#0d0e14] ring-1 ring-white/[0.08]">
      <div className="screen-wall absolute inset-0" />
      <div className="mini-notch absolute top-0 left-1/2 h-3.5 w-16 -translate-x-1/2 rounded-b-[8px] bg-black ring-1 ring-white/10" />
      <div className="mini-video absolute inset-0 grid place-items-center bg-gradient-to-br from-[#ff6fa8] via-[#8b7bff] to-[#3fe0b0]">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-black/40 text-white">
          <svg viewBox="0 0 24 24" className="h-4 w-4 translate-x-[1px]" fill="currentColor">
            <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" />
          </svg>
        </span>
      </div>
    </div>
  );
}

export function Light() {
  const ref = useSectionScene<HTMLElement>("light", "idle");
  const tiles = [
    { big: "3 MB", title: "A tiny download", body: "The whole installer. It installs just for you, with no admin rights.", viz: <InstallerViz />, tone: "#8b7bff" },
    { big: "0", title: "Accounts, ads or analytics", body: "Your notes, clips and tasks never leave your PC. It only checks for updates.", viz: <PrivacyViz />, tone: "#3fe0b0" },
    { big: "Auto-hide", title: "Out of your way", body: "Everything around it clicks through, and it slides away for fullscreen games and videos.", viz: <AutoHideViz />, tone: "#ff8fb8" },
  ];
  return (
    <section ref={ref} data-guide="I'm light, too: about 150 MB, and I step aside when you play games." data-guide-pose="idle" className="px-6 py-28">
      <div className="mx-auto max-w-[1240px]">
        <Reveal className="max-w-[720px]">
          <Kicker color="var(--color-mint)">Light by design</Kicker>
          <Heading>
            Small, quiet, <Serif>and yours.</Serif>
          </Heading>
        </Reveal>
        <div className="mt-14 grid gap-4 md:grid-cols-3">
          {tiles.map((t, i) => (
            <Reveal key={t.title} delay={i * 0.08}>
              <Tile tone={t.tone} className="h-full">
                <div className="relative z-10 font-display text-[54px] leading-none font-semibold tracking-tight">{t.big}</div>
                <div className="relative z-10 mt-3">
                  <TileHead title={t.title} body={t.body} />
                </div>
                {t.viz}
              </Tile>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

// ───────────────────────── everything inside ─────────────────────────

const TASKS = ["Ship the landing page", "Call mom at 6", "Book flights", "Water the plants"];
function PlanViz() {
  const [done, setDone] = useState(0);
  const ref = useLoop(1100, () => setDone((d) => (d >= TASKS.length + 1 ? 0 : d + 1)));
  const days = ["M", "T", "W", "T", "F", "S", "S"];
  return (
    <div ref={ref} className="relative mt-6 grid gap-4 sm:grid-cols-[1.3fr_1fr]">
      <div className="space-y-2">
        {TASKS.map((t, i) => (
          <div key={t} className="flex items-center gap-3 rounded-[14px] bg-black/30 px-4 py-3 ring-1 ring-white/[0.05]">
            <motion.span animate={i < done ? { scale: [1, 1.25, 1], backgroundColor: "#3fe0b0", borderColor: "#3fe0b0" } : { scale: 1, backgroundColor: "rgba(0,0,0,0)", borderColor: "rgba(255,255,255,0.3)" }} className="grid h-5 w-5 shrink-0 place-items-center rounded-full border-2">
              {i < done && <Check size={12} strokeWidth={3.5} className="text-black" />}
            </motion.span>
            <span className={cx("text-[14px] transition-colors", i < done ? "text-ink-3 line-through" : "text-ink")}>{t}</span>
          </div>
        ))}
      </div>
      <div className="rounded-[14px] bg-black/30 p-4 ring-1 ring-white/[0.05]">
        <div className="text-[12.5px] font-semibold text-ink-2">This week</div>
        <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
          {days.map((d, i) => (
            <div key={i} className="flex flex-col items-center gap-1.5">
              <span className="text-[11px] text-ink-4">{d}</span>
              <span className={cx("h-14 w-full rounded-full", i === 3 ? "bg-white" : "bg-white/[0.06]")} style={i !== 3 ? { background: `linear-gradient(to top, color-mix(in oklab, #5ec3ff ${20 + ((i * 37) % 60)}%, transparent), transparent)` } : undefined} />
            </div>
          ))}
        </div>
        <div className="mt-3 rounded-[10px] bg-mint/15 px-3 py-2 text-[12px] text-mint">Standup · in 5 min</div>
      </div>
    </div>
  );
}

function StashViz() {
  const cards = [
    { t: "https://island.thegrandeur.studio", c: "#5ec3ff", k: "Link" },
    { t: "#8B7BFF", c: "#8b7bff", k: "Colour" },
    { t: "npm run deploy", c: "#3fe0b0", k: "Code" },
  ];
  return (
    <div className="relative mt-6 h-[150px]">
      {cards.map((c, i) => (
        <div
          key={c.t}
          className="fan absolute top-0 left-1/2 w-[78%] max-w-[360px] rounded-[16px] bg-[#1b1b23] px-4 py-3 shadow-[0_20px_40px_-18px_rgb(0_0_0/0.9),0_0_0_1px_rgb(255_255_255/0.08)] transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)]"
          style={{ ["--i" as string]: i - 1, zIndex: 3 - i }}
        >
          <div className="text-[11.5px] font-medium" style={{ color: c.c }}>
            {c.k}
          </div>
          <div className="mt-0.5 truncate font-mono text-[13px] text-ink">{c.t}</div>
        </div>
      ))}
    </div>
  );
}

const NOTES = [
  { app: "Teams", t: "Priya: can you review the PR?", c: "#7b83eb" },
  { app: "Outlook", t: "Flight to Goa · check-in open", c: "#3a96dd" },
  { app: "Slack", t: "#launch · we're live! 🎉", c: "#e01e5a" },
];
function ActivityViz() {
  const [n, setN] = useState(1);
  const ref = useLoop(1600, () => setN((x) => (x >= NOTES.length ? 1 : x + 1)));
  return (
    <div ref={ref} className="relative mt-5 h-[150px] space-y-2 overflow-hidden">
      <AnimatePresence initial={false}>
        {NOTES.slice(0, n)
          .reverse()
          .map((x) => (
            <motion.div key={x.app} layout initial={{ opacity: 0, y: -20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-3 rounded-[14px] bg-black/30 px-3 py-2.5 ring-1 ring-white/[0.05]">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] text-[12px] font-bold text-white" style={{ background: x.c }}>
                {x.app[0]}
              </span>
              <span className="min-w-0">
                <span className="block text-[11.5px] text-ink-3">{x.app}</span>
                <span className="block truncate text-[13px] text-ink">{x.t}</span>
              </span>
            </motion.div>
          ))}
      </AnimatePresence>
    </div>
  );
}

function Ring({ v, icon, label }: { v: number; icon: ReactNode; label: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative grid h-16 w-16 place-items-center">
        <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90">
          <circle cx="32" cy="32" r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="5" />
          <motion.circle cx="32" cy="32" r={r} fill="none" stroke="#3fe0b0" strokeWidth="5" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} whileInView={{ strokeDashoffset: c * (1 - v) }} transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }} />
        </svg>
        <span className="text-ink-2">{icon}</span>
      </div>
      <span className="text-[12px] text-ink-3">
        {label} <span className="text-ink">{Math.round(v * 100)}%</span>
      </span>
    </div>
  );
}

function DeviceViz() {
  const [pts, setPts] = useState(() => Array.from({ length: 24 }, (_, i) => 30 + Math.sin(i / 2) * 12));
  const ref = useLoop(500, () => setPts((p) => [...p.slice(1), Math.max(6, Math.min(58, p[p.length - 1] + (Math.random() - 0.5) * 22))]));
  const d = pts.map((y, i) => `${i === 0 ? "M" : "L"} ${(i / (pts.length - 1)) * 200} ${64 - y}`).join(" ");
  return (
    <div ref={ref} className="relative mt-5">
      <div className="flex justify-around">
        <Ring v={0.76} icon={<Headphones size={18} />} label="AirPods" />
        <Ring v={0.42} icon={<Mouse size={18} />} label="Mouse" />
      </div>
      <div className="mt-4 rounded-[14px] bg-black/30 p-3 ring-1 ring-white/[0.05]">
        <div className="mb-1 flex items-center gap-1.5 text-[11.5px] text-ink-3">
          <Cpu size={12} /> CPU
        </div>
        <svg viewBox="0 0 200 64" className="h-12 w-full" preserveAspectRatio="none">
          <path d={`${d} L 200 64 L 0 64 Z`} fill="url(#cpu)" />
          <path d={d} fill="none" stroke="#8b7bff" strokeWidth="2" />
          <defs>
            <linearGradient id="cpu" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#8b7bff" stopOpacity="0.4" />
              <stop offset="1" stopColor="#8b7bff" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    </div>
  );
}

function PrompterViz() {
  return (
    <div className="relative mt-5 h-[150px] overflow-hidden rounded-[14px] bg-black/40 ring-1 ring-white/[0.05] [mask-image:linear-gradient(transparent,black_30%,black_70%,transparent)]">
      <div className="prompter px-5 text-center font-display text-[17px] leading-[1.55] font-medium text-ink-2">
        Hi everyone, thanks for joining. Today I want to walk you through the launch plan, what we shipped this week, and what comes next. First, the beta opens on Monday. Second, the website is live. And third, we have a cat. Hi everyone, thanks for joining. Today I want to walk you through the launch plan.
      </div>
      <div className="pointer-events-none absolute inset-x-4 top-1/2 h-8 -translate-y-1/2 rounded-[8px] bg-mint/10 ring-1 ring-mint/30" />
    </div>
  );
}

function LearnViz() {
  const ref = useRef<HTMLDivElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  useGSAP(() => {
    if (!num.current) return;
    gsap.fromTo(num.current, { textContent: 0 }, { textContent: 25, snap: { textContent: 1 }, duration: 2, ease: "power2.out", scrollTrigger: { trigger: ref.current, start: "top 85%" } });
  });
  return (
    <div ref={ref} className="relative mt-5 flex h-[150px] items-center justify-center gap-6">
      <div className="relative grid h-28 w-28 place-items-center">
        <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90">
          <circle cx="60" cy="60" r="50" fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="9" />
          <motion.circle cx="60" cy="60" r="50" fill="none" stroke="#f6a94f" strokeWidth="9" strokeLinecap="round" strokeDasharray={314} initial={{ strokeDashoffset: 314 }} whileInView={{ strokeDashoffset: 0 }} transition={{ duration: 2, ease: [0.22, 1, 0.36, 1] }} />
        </svg>
        <span className="text-center">
          <span ref={num} className="block font-display text-[34px] leading-none font-semibold tabular-nums">
            25
          </span>
          <span className="text-[11px] text-ink-3">lessons</span>
        </span>
      </div>
    </div>
  );
}

export function Everything() {
  const ref = useSectionScene<HTMLElement>("everything", "idle");
  return (
    <section ref={ref} data-guide="And that's not all. Here's everything else we can do together!" data-guide-pose="proud" className="px-6 py-28">
      <div className="mx-auto max-w-[1240px]">
        <Reveal className="mx-auto max-w-[760px] text-center">
          <Heading>
            And a lot more <Serif>tucked inside.</Serif>
          </Heading>
          {canDemo() && <p className="mx-auto mt-5 max-w-[520px] text-[16px] text-ink-2">Every tile opens the real thing in the notch above.</p>}
        </Reveal>
        <div className="mt-14 grid gap-4 md:grid-cols-4">
          <Reveal className="md:col-span-2 md:row-span-2">
            <Tile tone="#5ec3ff" className="h-full">
              <TileHead title="Plan" body="Agenda, tasks you type like a sentence, and a calendar with reminders and a Join button for every meeting." />
              <PlanViz />
              <TryInNotch tab="agenda" label="Open Plan in the notch" />
            </Tile>
          </Reveal>
          <Reveal delay={0.06} className="md:col-span-2">
            <Tile tone="#ffc94a" className="h-full">
              <TileHead title="Library" body="Clipboard history, saved links and files, and docs with checklists. Drag anything back out." />
              <StashViz />
              <TryInNotch tab="clipboard" label="Open your clipboard" />
            </Tile>
          </Reveal>
          <Reveal delay={0.1}>
            <Tile tone="#ff8fb8" className="h-full">
              <TileHead title="Activity" body="Windows notifications and an on-a-call light." />
              <ActivityViz />
              <TryInNotch tab="alerts" label="Open" />
            </Tile>
          </Reveal>
          <Reveal delay={0.14}>
            <Tile tone="#3fe0b0" className="h-full">
              <TileHead title="Device" body="CPU, memory, and your earbuds' battery." />
              <DeviceViz />
              <TryInNotch tab="bluetooth" label="Open" />
            </Tile>
          </Reveal>
          <Reveal delay={0.06} className="md:col-span-2">
            <Tile tone="#3fe0b0" className="h-full">
              <TileHead title="Teleprompter" body="Your script right under the camera, following your voice, so you can look people in the eye on calls." />
              <PrompterViz />
              <TryInNotch tab="prompter" label="Open the teleprompter" />
            </Tile>
          </Reveal>
          <Reveal delay={0.1} className="md:col-span-2">
            <Tile tone="#f6a94f" className="h-full">
              <TileHead title="Learn" body="A short tour on day one and 25 hands-on lessons, so you find every corner without a manual." />
              <LearnViz />
              <TryInNotch tab="learn" label="Open Learn" />
            </Tile>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/**
 * The story: one pinned chapter per feature. Scrolling plays a little film on a pretend Windows
 * desktop (windows open, the cursor clicks, keys are pressed) and, at the right moment, the real
 * notch at the top of the page reacts: the same app people will install.
 */
import { FilesChapter, LinesChapter, PhoneChapter } from "./New";
import { AnimatePresence, motion } from "motion/react";
import { Bell, Calendar, Droplet, Eye, FileText, Flag, Globe, Mouse, Music2, Palette, RotateCcw, Send, Terminal, Video } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { albumArt } from "../../demo/art";
import { Cursor, Key, Overlay, Win } from "../desktop";
import { COMPACT, DESKTOP, forward, gsap, ownWhileCentered, reducedMotion, ScrollTrigger, SplitText, useGSAP } from "../motion";
import { canDemo, claim, notchRowRect, own, scene, send, useNotch, type AgentStep, type Scene } from "../notch";
import { hidePhoneDrag, phoneDrag } from "../phoneDrag";
import { Serif, cx } from "../ui";

type TL = gsap.core.Timeline;
type Q = (sel: string) => HTMLElement[];

/** Centre of `el`, relative to `stage`. */
export function rel(el: Element, stage: Element) {
  const a = el.getBoundingClientRect();
  const b = stage.getBoundingClientRect();
  return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 };
}
/** The notch, relative to `stage` (the chapter is pinned at the top of the window). */
function notchIn(stage: Element, section: Element) {
  const s = stage.getBoundingClientRect();
  const p = section.getBoundingClientRect();
  return { x: p.width / 2 - (s.left - p.left), y: 18 - (s.top - p.top) };
}

/** The cursor glides to `target`'s centre (relative to the stage), then clicks. */
export function moveAndClick(tl: TL, cursor: HTMLElement, stage: HTMLElement, target: HTMLElement, at?: string | number) {
  const ring = cursor.querySelector("[data-click]")!;
  tl.to(cursor, { x: () => rel(target, stage).x - 3, y: () => rel(target, stage).y - 3, opacity: 1, duration: 0.55, ease: "power2.inOut" }, at);
  tl.to(cursor, { scale: 0.86, duration: 0.07, yoyo: true, repeat: 1, ease: "none" });
  tl.fromTo(ring, { opacity: 0.9, scale: 0.3 }, { opacity: 0, scale: 1.7, duration: 0.3, ease: "power1.out", immediateRender: false }, "<");
}

/** `el` lifts off `from` and flies along an arc into the notch, shrinking as it goes. */
function flyToNotch(tl: TL, el: HTMLElement, stage: HTMLElement, section: HTMLElement, from: HTMLElement, at?: string | number) {
  tl.set(el, { x: () => rel(from, stage).x, y: () => rel(from, stage).y, xPercent: -50, yPercent: -50, opacity: 1, scale: 1 }, at);
  tl.to(el, { scale: 1.08, duration: 0.15, ease: "power1.out" });
  // Two eases (sideways steady, upward accelerating) make a natural arc into the notch.
  tl.to(el, { x: () => notchIn(stage, section).x, duration: 0.75, ease: "power1.inOut" });
  tl.to(el, { y: () => notchIn(stage, section).y, scale: 0.3, duration: 0.75, ease: "power3.in" }, "<");
  tl.to(el, { opacity: 0, duration: 0.08 });
  const flash = section.querySelector("[data-flash]");
  if (flash) tl.fromTo(flash, { opacity: 0.95, scale: 0.6 }, { opacity: 0, scale: 1.3, duration: 0.45, ease: "power2.out", immediateRender: false }, "<");
}

/**
 * A real-looking drag: the cursor presses on `from`, a ghost of the item appears under it, and
 * cursor and ghost travel together to `to` (a point relative to the stage).
 */
function dragAlong(tl: TL, cursor: HTMLElement, ghost: HTMLElement, stage: HTMLElement, from: HTMLElement, to: () => { x: number; y: number }, at?: string | number) {
  tl.to(cursor, { x: () => rel(from, stage).x - 3, y: () => rel(from, stage).y - 3, opacity: 1, duration: 0.5, ease: "power2.inOut" }, at);
  tl.to(cursor, { scale: 0.86, duration: 0.06 });
  tl.set(ghost, { x: () => rel(from, stage).x, y: () => rel(from, stage).y, xPercent: -50, yPercent: -50, opacity: 0.95, scale: 0.9, rotate: -3 });
  tl.to(ghost, { scale: 1, rotate: 2, duration: 0.12 });
  tl.to(cursor, { x: () => to().x - 3, y: () => to().y - 3, duration: 0.9, ease: "power1.inOut" });
  tl.to(ghost, { x: () => to().x + 14, y: () => to().y + 16, rotate: -2, duration: 0.9, ease: "power1.inOut" }, "<0.03");
}
/** Let go: the ghost drops in and the cursor springs back. */
function release(tl: TL, cursor: HTMLElement, ghost: HTMLElement) {
  tl.to(ghost, { scale: 0.5, opacity: 0, duration: 0.25, ease: "power2.in" });
  tl.to(cursor, { scale: 1, duration: 0.1 }, "<");
}

// ───────────────────────── the chapter frame ─────────────────────────

/**
 * A pinned chapter. `build` writes its film into the timeline and marks where the notch changes
 * with labels named "s:<scene>"; the notch follows the scroll position through them, both ways.
 */
export function Chapter({ n, kicker, color, title, body, tryIt, children, build, mobile, length = 1.7, id, from = "idle", guide, guidePose }: { guide?: string; guidePose?: string; mobile?: (tl: TL, q: Q, sc: (name: Scene, at?: string | number) => void) => void; n: string; kicker: string; color: string; title: ReactNode; body: ReactNode; tryIt?: ReactNode; children: ReactNode; build: (tl: TL, q: Q, stage: HTMLElement, section: HTMLElement) => void; length?: number; id?: string; from?: Scene }) {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const section = root.current!;
      const q = gsap.utils.selector(section) as Q;
      // Words (not lines): they wrap by themselves at any width, so nothing breaks on a phone. Split
      // words stay plain text, so screen readers and search engines read the sentence as it is.
      const split = SplitText.create(q("[data-title]"), { type: "words", mask: "words", maskClass: "split-mask", aria: "none" });
      const bodyWords = SplitText.create(q("[data-body]"), { type: "words", aria: "none" });
      gsap.set(bodyWords.words, { opacity: 0.22 });
      // Room for descenders and italics inside each word's mask.
      gsap.set(split.masks, { padding: "0.08em 0.04em 0.16em", margin: "-0.08em -0.04em -0.16em" });
      // The serif phrase: a colour sweep runs through it once the words are up.
      // (On the words themselves: each word sits in its own animated wrapper.)
      const serif = split.words.filter((w) => (w as HTMLElement).closest(".font-serif"));
      gsap.set(serif, {
        backgroundImage: `linear-gradient(90deg, ${color}, #ffffff 48%, #ffffff)`,
        backgroundSize: "220% 100%",
        backgroundPosition: "100% 0",
        backgroundClip: "text",
        webkitBackgroundClip: "text",
        color: "transparent",
        webkitTextFillColor: "transparent",
      });
      // Plays as the chapter arrives (not tied to scrolling), in a few beats.
      // Starts when the chapter has almost arrived (not while it's still sliding in, where the
      // motion got lost), and replays each time you come back to it.
      const intro = gsap.timeline({ defaults: { ease: "expo.out" }, scrollTrigger: { trigger: section, start: "top 32%", toggleActions: "play none none reverse" } });
      intro
        .fromTo(q("[data-num]"), { opacity: 0 }, { opacity: 1, duration: 0.2 })
        .to(q("[data-num]"), { duration: 0.8, scrambleText: { text: n, chars: "0123456789", speed: 0.5 } }, "<")
        .from(q("[data-rule]"), { scaleX: 0, transformOrigin: "left center", duration: 0.9 }, "<0.1")
        .from(q("[data-kicker]"), { opacity: 0, x: -14, filter: "blur(4px)", duration: 0.8 }, "<0.2")
        .from(split.words, { yPercent: 118, rotate: 5, duration: 1.4, stagger: 0.085 }, "<0.05")
        .to(serif, { backgroundPosition: "0% 0", duration: 1.6, stagger: 0.14, ease: "power2.inOut" }, "-=0.7")
        .from(q("[data-body]"), { opacity: 0, y: 18, duration: 0.9 }, "<-0.9")
        .from(q("[data-try]"), { opacity: 0, y: 14, scale: 0.94, duration: 0.8 }, "<0.3");

      const key = `chapter-${n}`;
      claim(key, from);
      const mm = gsap.matchMedia();
      // Phones, touch and reduced motion: no pinning. The body text is simply readable.
      mm.add(COMPACT, () => {
        gsap.to(bodyWords.words, { opacity: 1, duration: 0.6, stagger: 0.012, delay: 0.5, scrollTrigger: { trigger: section, start: "top 75%" } });
        // A small looping film of the picture, running only while the chapter is on screen
        // (no scrubbing and no live notch on a phone, so it's cheap).
        if (mobile && !reducedMotion()) {
          const film = gsap.timeline({ repeat: -1, repeatDelay: 1.4, paused: true, defaults: { ease: "power3.out" } });
          // The live notch (when this phone runs it) follows the film, like the desktop one follows the scroll.
          mobile(film, q, (name, at) => void film.call(() => claim(key, name), undefined, at));
          // The picture decides: it plays while on screen and owns the notch while it's near the middle.
          const picture = q("[data-stage]")[0] ?? section;
          ScrollTrigger.create({
            trigger: picture,
            start: "top 92%",
            end: "bottom 8%",
            onToggle: (st) => {
              if (st.isActive) film.play();
              else {
                film.pause();
                hidePhoneDrag();
                claim(key, "idle");
              }
            },
          });
          ScrollTrigger.create({ trigger: picture, start: "top 70%", end: "bottom 30%", onToggle: (st) => st.isActive && own(key) });
        }
      });
      mm.add(DESKTOP, () => {
        // Reading effect: the body text lights up word by word as you scroll through the chapter.
        gsap.to(bodyWords.words, { opacity: 1, ease: "none", stagger: 0.08, scrollTrigger: { trigger: section, start: "top 30%", end: `+=${length * 70}%`, scrub: true } });
        const tl = gsap.timeline({
          defaults: { ease: "power3.out" },
          scrollTrigger: {
            trigger: section,
            start: "top top",
            end: `+=${length * 100}%`,
            pin: true,
            scrub: 0.9,
            anticipatePin: 1,
            // Where the scroll is in the film decides the notch's scene.
            onUpdate: (st) => {
              const t = st.progress * tl.duration();
              let name: Scene = from;
              Object.entries(tl.labels)
                .filter(([l, at]) => l.startsWith("s:") && at <= t)
                .sort((a, b) => a[1] - b[1])
                .forEach(([l]) => (name = l.slice(2) as Scene));
              claim(key, name);
            },
          },
        });
        build(tl, q, q("[data-stage]")[0], section);
        tl.to({}, { duration: 0.5 });
        const spacer = section.parentElement?.classList.contains("pin-spacer") ? section.parentElement : section;
        ownWhileCentered(spacer, key, own);
        // A thin progress line along the bottom of the chapter.
        gsap.fromTo(q("[data-progress]"), { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { trigger: section, start: "top top", end: `+=${length * 100}%`, scrub: true } });
      });
      // While pinned, the text drifts up a touch and the "try it" pill takes over.
      gsap.to(q("[data-copy]"), { y: -36, ease: "none", scrollTrigger: { trigger: section, start: "top top", end: `+=${length * 100}%`, scrub: true } });
      return () => (split.revert(), bodyWords.revert());
    },
    { scope: root },
  );
  return (
    <section ref={root} id={id} data-guide={guide} data-guide-pose={guidePose} className="relative overflow-hidden lg:h-screen lg:min-h-screen">
      <div data-flash aria-hidden className="pointer-events-none absolute top-0 left-1/2 z-20 h-40 w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0" style={{ background: `radial-gradient(closest-side, ${color}, transparent)` }} />
      <div className="mx-auto grid h-full max-w-[1320px] gap-10 px-6 pt-20 pb-14 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-center lg:gap-12 lg:pt-24 lg:pb-16">
        <div data-copy className="relative z-10 will-change-transform">
          <div className="mb-5 flex items-center gap-3">
            <span data-num className="w-6 font-mono text-[13px] text-ink-4">{n}</span>
            <span data-rule className="h-px w-10" style={{ background: `linear-gradient(90deg, rgb(255 255 255 / 0.15), ${color})` }} />
            <span data-kicker className="inline-flex items-center gap-2 text-[13px] font-medium text-ink-3">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: color, boxShadow: `0 0 12px ${color}` }} />
              {kicker}
            </span>
          </div>
          <h2 data-title className="font-display text-[clamp(36px,4.4vw,64px)] leading-[1.02] font-semibold tracking-[-0.035em] text-balance">
            {title}
          </h2>
          <p data-body className="mt-6 max-w-[460px] text-[17px] leading-relaxed text-ink-2">
            {body}
          </p>
          {tryIt && canDemo() && (
            <div data-try className="mt-8 inline-flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.03] py-2 pr-4 pl-3 text-[13.5px] text-ink-2" style={{ boxShadow: `0 0 0 1px color-mix(in oklab, ${color} 18%, transparent), 0 10px 30px -12px color-mix(in oklab, ${color} 60%, transparent)` }}>
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: color }} />
                <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: color }} />
              </span>
              {tryIt}
            </div>
          )}
        </div>
        <div data-stage className="relative h-[460px] lg:h-[min(620px,72vh)]">
          {children}
        </div>
      </div>
      <div data-progress aria-hidden className="absolute bottom-0 left-0 hidden h-px w-full origin-left lg:block" style={{ background: `linear-gradient(90deg, transparent, ${color})` }} />
    </section>
  );
}

const FLY = "pointer-events-none absolute top-0 left-0 z-20 opacity-0 will-change-transform";

// ───────────────────────── 01 · music ─────────────────────────

function MusicChapter() {
  return (
    <Chapter
      n="01"
      guide="Play any song and I'll show it right here, with play, skip and volume. I even dance to it!"
      guidePose="dance"
      kicker="Now playing"
      color="#ff8fb8"
      title={
        <>
          Your music, <Serif>always</Serif> in reach.
        </>
      }
      body="Spotify, YouTube in your browser, Apple Music, VLC: anything that plays shows up with its artwork and controls. Scroll on the notch to change the volume."
      tryIt="Hover the notch, scroll on it, or click it"
      mobile={(tl, q, sc) => {
        phoneDrag(tl, () => q("[data-cover]")[0], () => "notch", { finger: false, duration: 0.9 });
        sc("music");
        const [play] = q("[data-play]");
        tl.set(q("[data-icon-play]"), { opacity: 1, scale: 1 }).set(q("[data-icon-pause]"), { opacity: 0, scale: 0.5 }).set(q("[data-bar]"), { width: "8%" });
        tl.fromTo(q("[data-cover]"), { scale: 0.94 }, { scale: 1, duration: 0.7 });
        tl.to(play, { scale: 0.86, duration: 0.12, yoyo: true, repeat: 1 }, "+=0.4");
        tl.to(q("[data-icon-play]"), { opacity: 0, scale: 0.5, duration: 0.15 }, "<").to(q("[data-icon-pause]"), { opacity: 1, scale: 1, duration: 0.15 }, "<");
        tl.to(q("[data-bar]"), { width: "94%", duration: 6, ease: "none" });
        sc("music-open", "<2.5");
        tl.to(q("[data-cover]"), { scale: 1.05, duration: 3, yoyo: true, repeat: 1, ease: "sine.inOut" }, "<");
      }}
      build={(tl, q, stage, section) => {
        const [win] = q("[data-win]");
        const [play] = q("[data-play]");
        const [cursor] = q("[data-cursor]");
        tl.from(win, { y: 120, opacity: 0, rotateX: -18, transformPerspective: 1200, duration: 0.7 });
        tl.set(cursor, { x: () => stage.clientWidth * 0.95, y: () => stage.clientHeight * 0.95, opacity: 0 });
        moveAndClick(tl, cursor, stage, play);
        tl.to(q("[data-icon-play]"), { opacity: 0, scale: 0.4, duration: 0.15 }, "<");
        tl.to(q("[data-icon-pause]"), { opacity: 1, scale: 1, duration: 0.2 }, "<0.05");
        tl.fromTo(q("[data-eq]"), { opacity: 0.25 }, { opacity: 1, duration: 0.2 }, "<");
        tl.addLabel("s:music");
        tl.to(q("[data-bar]"), { width: "64%", duration: 1.2, ease: "none" });
        flyToNotch(tl, q("[data-fly]")[0], stage, section, q("[data-cover]")[0], "<0.1");
        tl.to(cursor, { opacity: 0, duration: 0.2 });
        tl.from(q("[data-callout]"), { opacity: 0, y: -16, duration: 0.4 });
        // ...and then the notch opens on the full player.
        tl.to({}, { duration: 0.4 });
        tl.addLabel("s:music-open");
        tl.to(win, { x: () => stage.clientWidth * 0.18, opacity: 0.35, scale: 0.92, duration: 0.5 });
        tl.to(q("[data-callout]"), { opacity: 0, duration: 0.3 }, "<");
        tl.from(q("[data-open-note]"), { opacity: 0, y: 16, duration: 0.4 });
      }}
    >
      <Win data-win data-mobile title="Music" icon={<Music2 size={13} className="text-pink" />} className="top-[10%] left-[4%] w-[min(560px,92%)]">
        <div className="relative flex gap-6 p-6 max-sm:gap-4 max-sm:p-4">
          <img data-cover src={albumArt(0)} alt="" className="h-40 w-40 shrink-0 rounded-[16px] max-sm:h-24 max-sm:w-24 shadow-[0_20px_40px_-14px_rgb(0_0_0/0.9)]" />
          <div className="min-w-0 flex-1 pt-1">
            <div className="text-[12px] font-semibold text-pink">Playing from City Lights</div>
            <div className="mt-1.5 font-display text-[26px] leading-tight font-semibold max-sm:text-[20px]">Midnight Drive</div>
            <div className="text-[14px] text-ink-2">Luna Park</div>
            <div className="mt-5 h-1 overflow-hidden rounded-full bg-white/10">
              <div data-bar className="h-full w-[24%] rounded-full bg-white/85" />
            </div>
            <div className="mt-5 flex items-center gap-4">
              <div data-play className="relative grid h-12 w-12 place-items-center rounded-full bg-white text-black">
                <svg data-icon-play viewBox="0 0 24 24" className="absolute h-5 w-5 translate-x-[1px]" fill="currentColor">
                  <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" />
                </svg>
                <svg data-icon-pause viewBox="0 0 24 24" className="absolute h-5 w-5 scale-50 opacity-0" fill="currentColor">
                  <rect x="6" y="4" width="4" height="16" rx="1.2" />
                  <rect x="14" y="4" width="4" height="16" rx="1.2" />
                </svg>
              </div>
              <div data-eq className="flex h-7 items-end gap-[3px] max-sm:[&>span:nth-child(n+9)]:hidden">
                {Array.from({ length: 14 }, (_, i) => (
                  <span key={i} className="eq-bar w-[4px] origin-bottom rounded-full bg-white/70" style={{ height: "100%", animationDelay: `${-i * 0.13}s`, animationDuration: `${0.7 + (i % 4) * 0.15}s` }} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </Win>
      <img data-fly src={albumArt(0)} alt="" aria-hidden className={cx(FLY, "h-24 w-24 rounded-[14px] shadow-2xl")} />
      <Cursor data-cursor className="opacity-0" />
      <div data-open-note className="absolute bottom-[4%] left-0 max-w-[340px] text-[13.5px] leading-snug text-ink-3">
        <span className="font-semibold text-ink">Click it to open the player:</span> artwork, seek, skip and volume, without leaving what you're doing.
      </div>
      <div data-callout className="absolute right-[2%] bottom-[8%] flex max-w-[300px] items-start gap-3 rounded-[18px] border border-white/10 bg-white/[0.04] p-4 backdrop-blur">
        <Mouse size={18} className="mt-0.5 shrink-0 text-pink" />
        <div className="text-[13.5px] leading-snug text-ink-2">
          <span className="font-semibold text-ink">Look up.</span> It's playing in the notch now. Scroll on it to change the volume.
        </div>
      </div>
    </Chapter>
  );
}

// ───────────────────────── 02 · clipboard ─────────────────────────

const SOURCES = [
  { id: "link", app: "Chrome", icon: <Globe size={13} className="text-[#5ec3ff]" />, text: "https://island.thegrandeur.studio", tone: "#5ec3ff", pos: "right-[0%] top-[4%]" },
  { id: "color", app: "Figma", icon: <Palette size={13} className="text-violet" />, text: "#8B7BFF", tone: "#8b7bff", pos: "right-[6%] top-[33%]" },
  { id: "code", app: "Terminal", icon: <Terminal size={13} className="text-mint" />, text: "npm run deploy", tone: "#3fe0b0", pos: "right-[0%] top-[60%]" },
];

function ClipChapter() {
  return (
    <Chapter
      n="02"
      guide="Copy anything and I keep it for you. Press Ctrl+Alt+V to see all of it."
      guidePose="curious"
      kicker="Clipboard"
      color="#ffc94a"
      length={2.1}
      title={
        <>
          Everything you copy, <Serif>one click</Serif> away.
        </>
      }
      body="Text, links, colours, code and screenshots are kept for you, sorted by the app they came from. Drag any of them straight into another app. Passwords from your password manager are skipped."
      tryIt="Copy any text on this page, then open the notch"
      mobile={(tl, q, sc) => {
        const cards = q("[data-src]");
        tl.fromTo(q("[data-doc]"), { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.5 });
        tl.fromTo(cards, { opacity: 0, x: 40 }, { opacity: 1, x: 0, stagger: 0.3, duration: 0.5 }, "-=0.1");
        // copy: each item flies up into the notch, which says it's kept
        cards.forEach((c, i) => {
          phoneDrag(tl, () => c.querySelector("[data-chip]") ?? c, () => "notch", { finger: false, duration: 0.8 });
          if (i === 0) sc("copied");
        });
        sc("clipboard-open", "+=0.3");
        // then drag one back out, into the note
        tl.to({}, { duration: 1.4 });
        phoneDrag(tl, () => "notch", () => q("[data-doc]")[0], { look: () => cards[0]?.querySelector("[data-chip]") ?? undefined });
        sc("idle");
        tl.to(cards, { opacity: 0.3, stagger: 0.08, duration: 0.3 }, "+=0.8");
      }}
      build={(tl, q, stage, section) => {
        const [doc] = q("[data-doc]");
        const [cursor] = q("[data-cursor]");
        const [sel] = q("[data-sel]");
        tl.from(doc, { x: -80, opacity: 0, duration: 0.6 });
        tl.set(cursor, { x: () => stage.clientWidth * 0.6, y: () => stage.clientHeight * 0.95, opacity: 0 });
        // Select the sentence.
        tl.to(cursor, { x: () => rel(sel, stage).x - sel.offsetWidth / 2, y: () => rel(sel, stage).y, opacity: 1, duration: 0.5, ease: "power2.inOut" });
        tl.to(cursor, { x: () => rel(sel, stage).x + sel.offsetWidth / 2, duration: 0.6, ease: "none" });
        tl.fromTo(q("[data-hl]"), { scaleX: 0 }, { scaleX: 1, duration: 0.6, ease: "none" }, "<");
        // Ctrl + C.
        tl.from(q("[data-keys]"), { opacity: 0, y: 30, scale: 0.85, duration: 0.35 });
        tl.to(q("[data-key-ctrl]"), { y: 4, duration: 0.08 });
        tl.to(q("[data-key-c]"), { y: 4, duration: 0.08 });
        tl.to(q("[data-key-ctrl], [data-key-c]"), { y: 0, duration: 0.12 });
        flyToNotch(tl, q("[data-fly-sel]")[0], stage, section, sel);
        tl.addLabel("s:copied");
        forward(tl, () => send({ type: "clip", text: "Launch on Monday at 9:30", source: "Notepad" }));
        tl.to(q("[data-keys]"), { opacity: 0, y: 20, duration: 0.3 }, "<");
        tl.to(cursor, { opacity: 0, duration: 0.2 }, "<");
        // Three more apps, three more copies.
        tl.to(doc, { opacity: 0.35, scale: 0.96, duration: 0.4 });
        SOURCES.forEach((s, i) => {
          const [w] = q(`[data-src="${s.id}"]`);
          tl.from(w, { x: 90, opacity: 0, duration: 0.4 }, i ? "<0.15" : "<");
        });
        SOURCES.forEach((s, i) => {
          flyToNotch(tl, q(`[data-fly="${s.id}"]`)[0], stage, section, q(`[data-src="${s.id}"] [data-chip]`)[0], i ? "<0.1" : undefined);
          forward(tl, () => send({ type: "clip", text: s.text, source: s.app }));
        });
        // And back out: drag a clip into a chat.
        tl.to(q("[data-src]"), { opacity: 0, x: 40, duration: 0.35, stagger: 0.05 });
        tl.to(doc, { opacity: 0, duration: 0.3 }, "<");
        // The notch opens on the clipboard; a card is lifted out of it into the chat.
        tl.addLabel("s:clipboard-open");
        tl.from(q("[data-chat]"), { y: 80, opacity: 0, duration: 0.5 });
        const [drag] = q("[data-drag]");
        const [input] = q("[data-chat-input]");
        tl.set(drag, { x: () => notchIn(stage, section).x, y: () => notchIn(stage, section).y + 190, xPercent: -50, yPercent: -50, opacity: 1, scale: 0.85 });
        tl.to(drag, { x: () => rel(input, stage).x, y: () => rel(input, stage).y, scale: 1, duration: 0.8, ease: "power2.inOut" });
        tl.to(drag, { opacity: 0, scale: 0.8, duration: 0.15 });
        tl.from(q("[data-sent]"), { opacity: 0, y: 16, scale: 0.9, duration: 0.35 }, "<");
        tl.from(q("[data-drag-label]"), { opacity: 0, y: -10, duration: 0.3 });
      }}
    >
      <Win data-doc data-mobile title="Launch notes · Notepad" icon={<FileText size={13} className="text-[#5ec3ff]" />} className="top-[6%] left-[0%] w-[min(500px,78%)]" tone="#202028">
        <div className="space-y-3 p-6 font-mono text-[13.5px] leading-relaxed">
          <div className="font-sans text-[18px] font-semibold text-ink">Launch plan</div>
          <div className="h-2.5 w-[88%] rounded bg-white/[0.08]" />
          <div className="h-2.5 w-[72%] rounded bg-white/[0.08]" />
          <div className="text-ink-2">
            Confirmed with the team:{" "}
            <span data-sel className="relative whitespace-nowrap text-ink">
              <span data-hl className="absolute -inset-x-0.5 -inset-y-0.5 origin-left rounded-[3px] bg-[#3b6cff]/50" />
              <span className="relative">Launch on Monday at 9:30</span>
            </span>
          </div>
          <div className="h-2.5 w-[80%] rounded bg-white/[0.08]" />
          <div className="h-2.5 w-[55%] rounded bg-white/[0.08]" />
        </div>
      </Win>
      <div className={cx(FLY, "rounded-full bg-[#3b6cff] px-3 py-1.5 font-mono text-[13px] whitespace-nowrap text-white shadow-2xl")} data-fly-sel>
        Launch on Monday at 9:30
      </div>
      <div data-keys className="absolute bottom-[10%] left-[18%] flex items-center gap-2.5 opacity-100">
        <span data-key-ctrl>
          <Key>Ctrl</Key>
        </span>
        <span className="text-[18px] text-ink-3">+</span>
        <span data-key-c>
          <Key>C</Key>
        </span>
      </div>
      {SOURCES.map((s) => (
        <div key={s.id} data-src={s.id} data-mobile className={cx("absolute w-[260px] overflow-hidden rounded-[12px] bg-[#1d1d25] shadow-[0_30px_60px_-24px_rgb(0_0_0/0.95),0_0_0_1px_rgb(255_255_255/0.08)]", s.pos)}>
          <div className="flex h-8 items-center gap-2 border-b border-white/[0.06] px-3 text-[11.5px] text-ink-3">
            {s.icon}
            {s.app}
          </div>
          <div className="p-4">
            <span data-chip className="inline-flex max-w-full items-center gap-2 truncate rounded-lg px-2 py-1 font-mono text-[12.5px]" style={{ background: `color-mix(in oklab, ${s.tone} 18%, transparent)`, color: s.tone }}>
              {s.id === "color" && <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: s.tone }} />}
              {s.text}
            </span>
          </div>
        </div>
      ))}
      {SOURCES.map((s) => (
        <div key={s.id} data-fly={s.id} className={cx(FLY, "rounded-full px-3 py-1.5 font-mono text-[12.5px] whitespace-nowrap text-black shadow-2xl")} style={{ background: s.tone }}>
          {s.text}
        </div>
      ))}
      <Win data-chat title="Chat · Design team" icon={<Send size={12} className="text-violet" />} className="top-[34%] right-[-3%] w-[340px]">
        <div className="space-y-3 p-5">
          <div className="max-w-[78%] rounded-2xl rounded-bl-md bg-white/[0.07] px-3.5 py-2 text-[13.5px] text-ink-2">Where's the new site?</div>
          <div data-sent className="ml-auto flex w-fit max-w-[84%] items-center gap-2 rounded-2xl rounded-br-md bg-violet px-3.5 py-2 text-[13.5px] text-white">
            <Globe size={14} /> island.thegrandeur.studio
          </div>
          <div data-chat-input className="mt-2 flex h-10 items-center rounded-full bg-white/[0.06] px-4 text-[13px] text-ink-4">
            Type a message
          </div>
        </div>
      </Win>
      <div data-drag className={cx(FLY, "flex items-center gap-2 rounded-[12px] bg-[#1d1d25] px-3 py-2 text-[12.5px] text-ink shadow-[0_20px_40px_-10px_rgb(0_0_0/0.9),0_0_0_1px_rgb(255_255_255/0.12)]")}>
        <Globe size={14} className="text-[#5ec3ff]" /> island.thegrandeur.studio
      </div>
      <div data-drag-label className="absolute right-[-3%] bottom-[2%] w-[340px] text-[13.5px] text-ink-3">
        <span className="font-semibold text-ink">Drag it out</span> of the notch, into any app.
      </div>
    </Chapter>
  );
}

// ───────────────────────── 03 · coding agents ─────────────────────────

const AGENTS = ["Claude Code", "Codex", "Cursor", "Copilot CLI", "Gemini CLI", "Windsurf", "Antigravity", "OpenCode", "ZCode"];

function AgentChapter() {
  const step = useNotch((s) => s.agent);
  return (
    <Chapter
      n="07"
      guide="Coding with AI? When it needs your OK, you answer right from the notch."
      guidePose="curious"
      kicker="Coding agents"
      color="#8b7bff"
      length={1.6}
      title={
        <>
          Your AI agents ask. <Serif>You answer</Serif> from the notch.
        </>
      }
      body="Claude Code, Codex, Cursor, Copilot, Gemini and more report what they're doing. When one needs your permission, approve it from the notch, without hunting for the right terminal."
      tryIt="When it asks, press Allow in the notch"
      mobile={(tl, q, sc) => {
        sc("agent");
        const [cmd] = q("[data-cmd]");
        const text = cmd?.textContent || "";
        tl.fromTo(q("[data-term]"), { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5 });
        if (cmd) tl.fromTo(cmd, { text: "" }, { text: { value: text }, duration: 1.2, ease: "none" });
        tl.fromTo(q("[data-term] [data-tok]"), { opacity: 0, y: 8 }, { opacity: 1, y: 0, stagger: 0.35, duration: 0.35 });
        tl.fromTo(q("[data-agents] span"), { opacity: 0, y: 14, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, stagger: 0.06, duration: 0.3 });
        tl.to(q("[data-term], [data-agents]"), { opacity: 0.35, duration: 0.4 }, "+=1.6");
      }}
      build={(tl, q) => {
        tl.from(q("[data-term]"), { y: 100, opacity: 0, rotateX: -14, transformPerspective: 1200, duration: 0.6 });
        tl.fromTo(q("[data-cmd]"), { text: "" }, { text: { value: "add rate limiting to the login route" }, duration: 1, ease: "none" });
        tl.addLabel("s:agent");
        tl.from(q("[data-agents] span"), { opacity: 0, y: 14, stagger: 0.05, duration: 0.3 });
      }}
    >
      <div data-term data-mobile className="absolute top-[4%] left-[2%] w-[min(600px,96%)] overflow-hidden rounded-[14px] bg-[#0b0b10] shadow-[0_40px_90px_-30px_rgb(0_0_0/0.95),0_0_0_1px_rgb(255_255_255/0.09)]">
        <div className="flex h-9 items-center gap-2 border-b border-white/[0.06] px-4">
          <Terminal size={13} className="text-ink-3" />
          <span className="flex-1 font-mono text-[12px] text-ink-3">web-app — claude</span>
        </div>
        <AgentLog step={step} />
      </div>
      <div data-agents data-mobile className="absolute bottom-[2%] left-[2%] flex max-w-[96%] flex-wrap gap-2">
        {AGENTS.map((a) => (
          <span key={a} className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[12.5px] text-ink-2">
            {a}
          </span>
        ))}
      </div>
      <AskBeam on={step === "asking"} />
    </Chapter>
  );
}

/** The terminal's lines, following the demo agent's real progress in the notch. */
function AgentLog({ step: live }: { step: AgentStep }) {
  // Without the live notch (phones, touch) the terminal shows the finished story.
  const step: AgentStep = canDemo() ? live : "done";
  const order: AgentStep[] = ["start", "reading", "asking", "edited", "done"];
  const at = step === "denied" ? 3 : order.indexOf(step);
  const lines: { show: boolean; node: ReactNode }[] = [
    { show: at >= 0, node: <span className="text-ink-3">● Reading src/auth/login.ts</span> },
    { show: at >= 1, node: <span className="text-ink-3">● Searching for “rateLimit”</span> },
    {
      show: at >= 2,
      node:
        at === 2 ? (
          <span className="text-amber">◆ Wants to edit src/auth/login.ts · approve it in the notch ↑</span>
        ) : step === "denied" ? (
          <span className="text-bad">✕ Edit denied. Stopped.</span>
        ) : (
          <span className="text-mint">
            ✓ Edited src/auth/login.ts <span className="opacity-80">+18</span> <span className="text-bad/80">−4</span>
          </span>
        ),
    },
    { show: at >= 4, node: <span className="text-ink">✓ Done. Rate limiting added to /login. Tests pass.</span> },
  ];
  const finished = step === "done" || step === "denied";
  return (
    <div className="min-h-[300px] space-y-2.5 p-5 font-mono text-[13.5px] leading-relaxed">
      <div>
        <span className="text-violet">❯ </span>
        <span data-cmd className={cx(step === "idle" && canDemo() && "caret")}>
          {canDemo() ? "" : "add rate limiting to the login route"}
        </span>
      </div>
      {lines.map(
        (l, i) =>
          l.show && (
            <motion.div key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35 }}>
              {l.node}
            </motion.div>
          ),
      )}
      {step === "asking" && (
        <motion.div animate={{ opacity: [0.35, 1, 0.35] }} transition={{ duration: 1.5, repeat: Infinity }} className="text-[12px] text-ink-3">
          waiting for you…
        </motion.div>
      )}
      {finished && canDemo() && (
        <button onClick={() => scene("agent", true)} className="mt-3 inline-flex items-center gap-1.5 font-sans text-[12.5px] font-medium text-ink-3 transition-colors hover:text-ink">
          <RotateCcw size={13} /> Run it again
        </button>
      )}
    </div>
  );
}

/** While the agent waits, a glowing dashed line runs from the terminal up to the notch. */
function AskBeam({ on }: { on: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [d, setD] = useState("");
  useEffect(() => {
    if (!on || !ref.current) return;
    const s = ref.current.parentElement!.getBoundingClientRect();
    const sec = ref.current.closest("section")!.getBoundingClientRect();
    const fromX = s.width * 0.42;
    const fromY = s.height * 0.02;
    const toX = sec.width / 2 - (s.left - sec.left);
    const toY = 40 - (s.top - sec.top);
    setD(`M ${fromX} ${fromY} C ${fromX} ${fromY - 120}, ${toX} ${toY + 160}, ${toX} ${toY}`);
  }, [on]);
  return (
    <div ref={ref} aria-hidden className="pointer-events-none absolute inset-0 overflow-visible">
      <AnimatePresence>
        {on && d && (
          <motion.svg key="beam" className="absolute inset-0 h-full w-full overflow-visible" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.path d={d} fill="none" stroke="#ffc94a" strokeWidth={2} strokeDasharray="6 8" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: "easeInOut" }} style={{ filter: "drop-shadow(0 0 6px #ffc94a)" }} />
          </motion.svg>
        )}
      </AnimatePresence>
    </div>
  );
}

// ───────────────────────── 04 · plan ─────────────────────────

function PlanChapter() {
  return (
    <Chapter
      n="08"
      guide="Your day in one place: tasks, events and a Join button for your next meeting."
      guidePose="idle"
      kicker="Plan"
      color="#5ec3ff"
      length={1.8}
      title={
        <>
          Type it like a sentence. <Serif>It sorts itself out.</Serif>
        </>
      }
      body="Tasks understand dates, times and priorities as you type them. Your calendar counts down to the next meeting and puts a Join button right in the notch."
      tryIt="Open the notch: your task is in Plan"
      mobile={(tl, q, sc) => {
        sc("meeting");
        tl.fromTo(q("[data-qa]"), { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5 });
        tl.fromTo(q("[data-qa] [data-tok]"), { opacity: 0, y: 8 }, { opacity: 1, y: 0, stagger: 0.25, duration: 0.3 });
        tl.fromTo(q("[data-task]"), { opacity: 0, y: 20, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.45 });
        tl.fromTo(q("[data-cal]"), { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5 });
        tl.fromTo(q("[data-cal] [data-day]"), { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, stagger: 0.012, duration: 0.2 }, "<0.15");
        tl.fromTo(q("[data-meet]"), { scale: 1 }, { scale: 1.04, duration: 0.3, yoyo: true, repeat: 3, ease: "sine.inOut" }, "+=0.3");
        tl.to(q("[data-qa], [data-cal]"), { opacity: 0.4, duration: 0.4 }, "+=0.8");
      }}
      build={(tl, q) => {
        tl.from(q("[data-qa]"), { y: 60, opacity: 0, duration: 0.5 });
        tl.to(q("[data-qa-text]"), { text: { value: "Call mom tomorrow 6pm !high" }, duration: 1.1, ease: "none" });
        tl.to(q("[data-qa-text]"), { opacity: 0, duration: 0.15 });
        tl.fromTo(q("[data-tok]"), { opacity: 0, y: 8 }, { opacity: 1, y: 0, stagger: 0.12, duration: 0.3 }, "<");
        tl.from(q("[data-task]"), { y: 30, opacity: 0, scale: 0.96, duration: 0.45 });
        forward(tl, () => send({ type: "task", text: "Call mom tomorrow 6pm !high" }));
        tl.from(q("[data-cal]"), { x: 80, opacity: 0, duration: 0.5 });
        tl.from(q("[data-cal] [data-day]"), { opacity: 0, scale: 0.6, stagger: { each: 0.008, from: "start" }, duration: 0.2 }, "<0.2");
        tl.from(q("[data-meet]"), { y: 20, opacity: 0, duration: 0.4 });
        tl.addLabel("s:meeting");
        tl.from(q("[data-meet-callout]"), { opacity: 0, y: -12, duration: 0.35 });
      }}
    >
      <div data-qa data-mobile className="absolute top-[6%] left-0 w-[min(560px,94%)] rounded-[18px] bg-[#16161d] p-2 shadow-[0_30px_70px_-30px_rgb(0_0_0/0.95),0_0_0_1px_rgb(255_255_255/0.09)]">
        <div className="relative flex h-14 items-center gap-3 rounded-[12px] bg-white/[0.04] px-4 text-[17px] max-sm:gap-2 max-sm:px-2.5 max-sm:text-[clamp(12px,3.7vw,17px)]">
          <span className="text-[22px] leading-none text-ink-3 max-sm:text-[18px]">+</span>
          <span className="relative flex-1">
            <span data-qa-text className="caret text-ink" />
            <span className="absolute inset-0 flex items-center gap-1.5 whitespace-nowrap max-sm:gap-1">
              <span data-tok className="opacity-0">
                Call mom
              </span>
              <span data-tok className="rounded-md bg-[#5ec3ff]/20 px-1.5 max-sm:px-1 text-[#8fd6ff] opacity-0">
                tomorrow
              </span>
              <span data-tok className="rounded-md bg-violet/25 px-1.5 max-sm:px-1 text-[#c9c1ff] opacity-0">
                6pm
              </span>
              <span data-tok className="rounded-md bg-[#ff6b7d]/20 px-1.5 max-sm:px-1 text-[#ff9aa7] opacity-0">
                !high
              </span>
            </span>
          </span>
        </div>
        <div data-task className="mt-2 flex items-center gap-3 rounded-[12px] px-4 py-3">
          <span className="h-5 w-5 rounded-full border-2 border-white/30" />
          <span className="flex-1">
            <span className="block text-[15px] text-ink">Call mom</span>
            <span className="mt-0.5 flex items-center gap-3 text-[12.5px] text-ink-3">
              <span className="inline-flex items-center gap-1 text-[#8fd6ff]">
                <Calendar size={12} /> Tomorrow, 6:00 PM
              </span>
              <span className="inline-flex items-center gap-1 text-[#ff9aa7]">
                <Flag size={12} /> High
              </span>
            </span>
          </span>
        </div>
      </div>
      <MiniCalendar />
      <div data-meet-callout className="absolute top-[42%] left-0 flex max-w-[260px] items-start gap-3 rounded-[18px] border border-white/10 bg-white/[0.04] p-4 backdrop-blur">
        <Bell size={18} className="mt-0.5 shrink-0 text-[#5ec3ff]" />
        <div className="text-[13.5px] leading-snug text-ink-2">
          <span className="font-semibold text-ink">Look up.</span> The notch is counting down to your standup, with a Join button.
        </div>
      </div>
    </Chapter>
  );
}

function MiniCalendar() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const busy = new Set([3, 8, 12, 15, 19, 22, 26].map((d) => ((now.getDate() + d) % days) + 1));
  return (
    <div data-cal data-mobile className="absolute top-[36%] right-0 w-[min(360px,72%)] rounded-[18px] bg-[#16161d] p-4 shadow-[0_30px_70px_-30px_rgb(0_0_0/0.95),0_0_0_1px_rgb(255_255_255/0.09)]">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[15px] font-semibold">{now.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>
        <Calendar size={15} className="text-ink-3" />
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[12px]">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i} className="pb-1 text-ink-4">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const d = i + 1;
          const today = d === now.getDate();
          return (
            <span key={d} data-day className={cx("relative grid h-[26px] place-items-center rounded-full text-[11.5px]", today ? "bg-white font-semibold text-black" : "text-ink-2")}>
              {d}
              {busy.has(d) && !today && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#5ec3ff]" />}
            </span>
          );
        })}
      </div>
      <div data-meet className="mt-3 flex items-center gap-3 rounded-[12px] bg-white/[0.05] p-3">
        <span className="h-9 w-1 rounded-full bg-mint" />
        <span className="flex-1">
          <span className="block text-[14px] font-medium">Standup with the team</span>
          <span className="text-[12.5px] text-ink-3">in 5 min</span>
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-mint px-3 py-1 text-[12px] font-semibold text-black">
          <Video size={12} /> Join
        </span>
      </div>
    </div>
  );
}

// ───────────────────────── 05 · focus & wellness ─────────────────────────

function FocusChapter() {
  const R = 130;
  const C = 2 * Math.PI * R;
  return (
    <Chapter
      n="10"
      guide="Start a focus timer. I'll remind you to drink water and rest your eyes."
      guidePose="work"
      kicker="Focus & wellness"
      color="#3fe0b0"
      length={1.8}
      title={
        <>
          Deep work, <Serif>gentle breaks.</Serif>
        </>
      }
      body="A focus timer that lives where you look anyway, and kind reminders for water, stretching and resting your eyes. They wait while you're on a call."
      tryIt="Tap +1 glass when the reminder shows"
      mobile={(tl, q, sc) => {
        const [arc] = q("[data-arc]");
        const C = parseFloat(getComputedStyle(arc).strokeDasharray) || 817;
        const [mins] = q("[data-mins]");
        const secs = mins?.nextElementSibling as HTMLElement | null;
        const fills = q("[data-glass]:nth-child(n+4) [data-fill]");
        // In step with the notch: both start a 25-minute session together and count real seconds.
        const SESSION = 25 * 60;
        let started = 0;
        const show = (left: number) => {
          if (mins) mins.textContent = String(Math.floor(left / 60));
          if (secs) secs.textContent = `:${String(left % 60).padStart(2, "0")}`;
        };
        tl.call(() => show(SESSION));
        tl.set(arc, { strokeDashoffset: C });
        sc("focus");
        tl.call(() => void (started = performance.now()));
        // the ring fills as the session starts, then follows the clock
        tl.to(arc, { strokeDashoffset: 0, duration: 0.8, ease: "power2.out" });
        tl.to(
          {},
          {
            duration: 4.2,
            onUpdate: () => {
              const left = Math.max(0, SESSION - Math.floor((performance.now() - started) / 1000));
              show(left);
              gsap.set(arc, { strokeDashoffset: C * (1 - left / SESSION) });
            },
          },
          "<",
        );
        // then the water reminder, in the notch and on the page
        sc("reminder");
        tl.fromTo(fills, { scaleY: 0 }, { scaleY: 1, stagger: 0.18, duration: 0.3 });
        tl.fromTo(q("[data-water]"), { y: 0 }, { y: -4, duration: 0.3, yoyo: true, repeat: 1 }, "<");
        tl.to({}, { duration: 1.2 });
      }}
      build={(tl, q) => {
        tl.from(q("[data-ring]"), { scale: 0.7, opacity: 0, duration: 0.5 });
        tl.addLabel("s:focus");
        tl.fromTo(q("[data-arc]"), { strokeDashoffset: C }, { strokeDashoffset: C * 0.08, duration: 1.6, ease: "none" });
        tl.fromTo(q("[data-mins]"), { textContent: 25 }, { textContent: 2, snap: { textContent: 1 }, duration: 1.6, ease: "none" }, "<");
        tl.to(q("[data-ring]"), { x: -60, scale: 0.8, opacity: 0.4, duration: 0.5 });
        tl.from(q("[data-water]"), { x: 80, opacity: 0, duration: 0.5 }, "<");
        tl.addLabel("s:reminder");
        tl.to(q("[data-glass] [data-fill]"), { scaleY: 1, stagger: 0.12, duration: 0.25 });
      }}
    >
      <div data-ring data-mobile className="absolute top-[4%] left-[2%] grid aspect-square w-[min(340px,70%)] place-items-center">
        <div className="absolute inset-10 rounded-full bg-mint/15 blur-3xl" />
        <svg viewBox="0 0 300 300" className="absolute inset-0 -rotate-90">
          <circle cx="150" cy="150" r={R} fill="none" stroke="rgb(255 255 255 / 0.07)" strokeWidth="12" />
          <circle data-arc cx="150" cy="150" r={R} fill="none" stroke="#3fe0b0" strokeWidth="12" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * 0.3} />
        </svg>
        <div className="relative text-center">
          <div className="text-[14px] font-semibold text-mint">Focus</div>
          <div className="font-display text-[72px] leading-none font-semibold tabular-nums tracking-tight">
            <span data-mins>18</span>
            <span className="text-ink-3">:00</span>
          </div>
          <div className="mt-2 text-[13px] text-ink-3">Session 2 of 4</div>
        </div>
      </div>
      <div data-water data-mobile className="absolute right-0 bottom-[6%] w-[min(380px,78%)] rounded-[24px] bg-[#16161d] p-6 shadow-[0_30px_70px_-30px_rgb(0_0_0/0.95),0_0_0_1px_rgb(255_255_255/0.09)]">
        <div className="flex items-center gap-2 text-[15px] font-semibold">
          <Droplet size={16} className="text-[#5ec3ff]" /> Water today
        </div>
        <div className="mt-5 flex justify-between">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} data-glass className="relative h-14 w-8 overflow-hidden rounded-t-[4px] rounded-b-[10px] border border-white/15">
              <div data-fill className="absolute inset-x-0 bottom-0 h-[80%] origin-bottom bg-[#5ec3ff]/80" style={{ transform: i < 3 ? "scaleY(1)" : "scaleY(0)" }} />
            </div>
          ))}
        </div>
        <div className="mt-4 text-[13px] text-ink-3">Your pet reminds you, right in the notch.</div>
      </div>
    </Chapter>
  );
}

// ───────────────────────── 03 · saved: files, PDFs and links ─────────────────────────

const PDFS = [
  { name: "Q4 Launch Plan.pdf", size: "2.4 MB" },
  { name: "Contract signed.pdf", size: "940 KB" },
  { name: "Brand Guidelines.pdf", size: "8.1 MB" },
  { name: "Invoice October.pdf", size: "186 KB" },
];

function PdfIcon({ className }: { className?: string }) {
  return (
    <span className={cx("relative grid h-11 w-9 shrink-0 place-items-end rounded-[5px] bg-[#f4f4f6] pb-1 shadow-sm", className)}>
      <span className="absolute top-0 right-0 h-2.5 w-2.5 rounded-bl-[3px] bg-[#d4d4da]" />
      <span className="mx-auto rounded-[3px] bg-[#e5322d] px-1 text-[8px] leading-[13px] font-bold text-white">PDF</span>
    </span>
  );
}

function StashChapter() {
  return (
    <Chapter
      n="04"
      guide="Drop files and links on the notch and I keep them in your Library. Drag them back out any time."
      guidePose="proud"
      kicker="Library"
      color="#ffc94a"
      length={1.9}
      title={
        <>
          Files, PDFs and links, <Serif>parked where you look.</Serif>
        </>
      }
      body="Drop a PDF or a link onto the notch and it's kept in your Library, sorted into folders, with a preview. Only the location is stored, never a copy. Drag it back out into an email or chat whenever you need it."
      tryIt="Drag any file from your PC onto the notch"
      mobile={(tl, q, sc) => {
        const [file] = q('[data-file="0"]');
        sc("idle");
        tl.set(q("[data-attached]"), { opacity: 0, scale: 0.8, y: -24 });
        tl.fromTo(file, { backgroundColor: "rgba(255,201,74,0)" }, { backgroundColor: "rgba(255,201,74,0.22)", duration: 0.35 }, "+=0.5");
        phoneDrag(tl, () => file, () => "notch");
        sc("stash-open");
        tl.to(file, { backgroundColor: "rgba(255,201,74,0)", duration: 0.3 });
        tl.to({}, { duration: 1.6 });
        phoneDrag(tl, () => "notch", () => q("[data-attach]")[0], { look: () => file });
        sc("idle");
        tl.fromTo(q("[data-attach]"), { backgroundColor: "rgba(94,195,255,0)" }, { backgroundColor: "rgba(94,195,255,0.12)", duration: 0.25 }, "<");
        tl.to(q("[data-attached]"), { opacity: 1, scale: 1, y: 0, duration: 0.55, ease: "back.out(2.4)" });
        tl.to(q("[data-attach]"), { backgroundColor: "rgba(94,195,255,0)", duration: 0.3 }, "+=1.8");
        tl.to(q("[data-attached]"), { opacity: 0, duration: 0.3 }, "<");
      }}
      build={(tl, q, stage, section) => {
        const [win] = q("[data-explorer]");
        const [file] = q('[data-file="0"]');
        const fly = (sel: string) => [...document.querySelectorAll<HTMLElement>(`[data-fly-layer="stash"] ${sel}`)];
        const [cursor] = fly("[data-cursor]");
        const [pdfGhost] = fly("[data-ghost-pdf]");
        const [linkGhost] = fly("[data-ghost-link]");
        const [outGhost] = fly("[data-ghost-out]");
        const notch = () => notchIn(stage, section);
        tl.from(win, { y: 100, opacity: 0, rotateX: -14, transformPerspective: 1200, duration: 0.6 });
        tl.set(cursor, { x: () => stage.clientWidth * 0.9, y: () => stage.clientHeight * 0.95, opacity: 0 });
        // 1 · drag the PDF up onto the notch: it opens its drop zone
        tl.to(file, { backgroundColor: "rgba(94,195,255,0.18)", duration: 0.1 });
        dragAlong(tl, cursor, pdfGhost, stage, file, () => ({ x: notch().x, y: notch().y + 6 }), "<");
        forward(tl, () => send({ type: "drag", phase: "enter", file: "C:/Users/you/Documents/Q4 Launch Plan.pdf" }));
        tl.to({}, { duration: 0.35 });
        forward(tl, () => send({ type: "drag", phase: "drop", file: "C:/Users/you/Documents/Q4 Launch Plan.pdf" }));
        release(tl, cursor, pdfGhost);
        tl.to(file, { backgroundColor: "rgba(0,0,0,0)", duration: 0.2 }, "<");
        // 2 · and a link from the browser
        tl.from(q("[data-browser]"), { x: 90, opacity: 0, duration: 0.5 });
        dragAlong(tl, cursor, linkGhost, stage, q("[data-url-chip]")[0], () => ({ x: notch().x, y: notch().y + 6 }));
        forward(tl, () => send({ type: "drag", phase: "enter", url: "https://www.notion.so/team/launch-checklist" }));
        tl.to({}, { duration: 0.35 });
        forward(tl, () => send({ type: "drag", phase: "drop", url: "https://www.notion.so/team/launch-checklist" }));
        release(tl, cursor, linkGhost);
        tl.to(cursor, { opacity: 0, duration: 0.2 });
        // 3 · the notch opens on Saved; drag a PDF back out into an email
        tl.addLabel("s:stash-open");
        tl.to(q("[data-explorer], [data-browser]"), { opacity: 0, scale: 0.94, duration: 0.45 });
        tl.from(q("[data-mail]"), { x: 80, opacity: 0, duration: 0.5 });
        // The drag starts on the PDF's row in the live notch (found when this point is reached, so
        // the notch has opened); if it can't be found it starts just under the notch.
        const start = () => {
          const r = notchRowRect("Q4 Launch Plan.pdf");
          if (!r) return { x: notch().x - 180, y: notch().y + 200 };
          const s = stage.getBoundingClientRect();
          return { x: r.x - s.left + 24, y: r.y - s.top + r.h / 2 };
        };
        tl.set(outGhost, { xPercent: -50, yPercent: -50, opacity: 0, scale: 0.9 });
        tl.call(() => void gsap.set([cursor, outGhost], { x: start().x, y: start().y }));
        tl.to(cursor, { opacity: 1, duration: 0.15 });
        // a beat on the document before it's picked up
        tl.to({}, { duration: 0.35 });
        tl.to(cursor, { scale: 0.86, duration: 0.06 });
        tl.to(outGhost, { opacity: 0.95, scale: 1, rotate: 2, duration: 0.15 });
        const into = () => rel(q("[data-attach]")[0], stage);
        tl.to(cursor, { x: () => into().x - 3, y: () => into().y - 3, duration: 1, ease: "power1.inOut" });
        tl.to(outGhost, { x: () => into().x + 14, y: () => into().y + 16, rotate: -2, duration: 1, ease: "power1.inOut" }, "<0.03");
        tl.to(q("[data-attach]"), { backgroundColor: "rgba(94,195,255,0.12)", borderColor: "rgba(94,195,255,0.6)", duration: 0.15 }, "-=0.25");
        release(tl, cursor, outGhost);
        tl.from(q("[data-attached]"), { opacity: 0, scale: 0.8, duration: 0.3 });
        tl.to(q("[data-attach]"), { backgroundColor: "rgba(0,0,0,0)", borderColor: "rgba(255,255,255,0.12)", duration: 0.2 }, "<");
        tl.to(cursor, { opacity: 0, duration: 0.2 });
        tl.from(q("[data-stash-note]"), { opacity: 0, y: 16, duration: 0.4 });
      }}
    >
      <Win data-explorer data-mobile title="Documents · File Explorer" icon={<FileText size={13} className="text-[#ffc94a]" />} className="top-[4%] left-0 w-[min(520px,82%)]" tone="#1c1c22">
        <div className="grid grid-cols-2 gap-2 p-4">
          {PDFS.map((f, i) => (
            <div key={f.name} data-file={i} className="flex items-center gap-3 rounded-[10px] px-2.5 py-2">
              <PdfIcon />
              <span className="min-w-0">
                <span className="block truncate text-[13px] text-ink">{f.name}</span>
                <span className="text-[11.5px] text-ink-3">{f.size}</span>
              </span>
            </div>
          ))}
        </div>
      </Win>
      <Win data-browser title="Launch checklist · Notion" icon={<Globe size={13} className="text-[#5ec3ff]" />} className="right-0 bottom-[16%] w-[min(440px,72%)]">
        <div className="p-4">
          <div data-url className="flex h-9 items-center gap-2 rounded-full bg-white/[0.06] pr-4 pl-1.5 font-mono text-[12.5px] text-ink-2">
            <span data-url-chip className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/10" title="Drag the address">
              <Globe size={13} className="text-[#5ec3ff]" />
            </span>
            notion.so/team/launch-checklist
          </div>
          <div className="mt-4 space-y-2">
            <div className="h-2.5 w-[80%] rounded bg-white/[0.08]" />
            <div className="h-2.5 w-[60%] rounded bg-white/[0.08]" />
          </div>
        </div>
      </Win>
      <Win data-mail data-mobile title="New message · Outlook" icon={<FileText size={13} className="text-[#3a96dd]" />} className="top-[30%] right-[-3%] w-[340px]">
        <div className="space-y-2 p-4 text-[12.5px]">
          <div className="flex gap-2 border-b border-white/[0.06] pb-2 text-ink-3">
            To <span className="text-ink">priya@studio.com</span>
          </div>
          <div className="border-b border-white/[0.06] pb-2 text-ink">Launch plan for Monday</div>
          <div className="text-ink-3">Here's the plan, have a look before standup.</div>
          <div data-attach className="mt-2 grid min-h-[58px] place-items-center rounded-[12px] border border-dashed border-white/12 p-2">
            <span data-attached className="flex w-full items-center gap-2.5 rounded-[10px] bg-white/[0.06] px-2.5 py-2">
              <PdfIcon className="h-8 w-7" />
              <span className="min-w-0">
                <span className="block truncate text-[12.5px] text-ink">Q4 Launch Plan.pdf</span>
                <span className="text-[11px] text-ink-3">2.4 MB · attached</span>
              </span>
            </span>
          </div>
        </div>
      </Win>
      <Overlay id="stash" stage={() => document.querySelector<HTMLElement>("[data-explorer]")?.closest("[data-stage]") ?? null}>
      <div data-ghost-pdf className={cx(FLY, "z-30 flex items-center gap-2 rounded-[12px] bg-[#1d1d25]/95 px-3 py-2 text-[12.5px] whitespace-nowrap text-ink shadow-[0_24px_50px_-12px_rgb(0_0_0/0.9)] ring-1 ring-white/20")} style={{ zIndex: 60 }}>
        <PdfIcon className="h-8 w-7" /> Q4 Launch Plan.pdf
      </div>
      <div data-ghost-link className={cx(FLY, "z-30 flex items-center gap-2 rounded-full bg-[#5ec3ff] px-3 py-1.5 text-[12.5px] font-medium whitespace-nowrap text-black shadow-[0_20px_40px_-10px_rgb(0_0_0/0.8)]")} style={{ zIndex: 60 }}>
        <Globe size={13} /> Launch checklist
      </div>
      <div data-ghost-out className={cx(FLY, "z-30 flex items-center gap-2 rounded-[12px] bg-[#1d1d25]/95 px-3 py-2 text-[12.5px] whitespace-nowrap text-ink shadow-[0_24px_50px_-12px_rgb(0_0_0/0.9)] ring-1 ring-white/20")} style={{ zIndex: 60 }}>
        <PdfIcon className="h-8 w-7" /> Q4 Launch Plan.pdf
      </div>
      <Cursor data-cursor className="opacity-0" />
      </Overlay>
      <div data-stash-note className="absolute bottom-0 left-0 max-w-[360px] text-[13.5px] leading-snug text-ink-3">
        <span className="font-semibold text-ink">Drag in, drag out.</span> Drop files and links on the notch to keep them; drag them back out into an email, a chat or a folder.
      </div>
    </Chapter>
  );
}

// ───────────────────────── 06 · notifications ─────────────────────────

const TOASTS = [
  { app: "Teams", tint: "#5b5fc7", title: "Priya Sharma", body: "Can you review the PR before standup?" },
  { app: "Outlook", tint: "#0f6cbd", title: "Flight to Goa", body: "Check-in is open for Friday's flight" },
  { app: "Slack", tint: "#4a154b", title: "#launch", body: "We're live! 🎉 The beta link works" },
  { app: "WhatsApp", tint: "#25d366", title: "Mom", body: "Did you eat? 🍲" },
];

function ActivityChapter() {
  return (
    <Chapter
      n="09"
      guide="Notifications come to me, tidy and grouped, so nothing gets lost."
      guidePose="curious"
      kicker="Notifications"
      color="#ff8fb8"
      length={1.6}
      from="activity"
      title={
        <>
          Every ping, <Serif>without the pile-up.</Serif>
        </>
      }
      body="Teams, Outlook, Slack, WhatsApp: Windows notifications glide into the notch and wait there, grouped by app, with an on-a-call light while you're in a meeting. Mute any app with one click."
      tryIt="Watch the notch, then open it"
      mobile={(tl, q, sc) => {
        sc("activity");
        const toasts = q("[data-toast]");
        tl.fromTo(toasts, { opacity: 0, x: 50 }, { opacity: 1, x: 0, stagger: 0.55, duration: 0.5 });
        tl.fromTo(q("[data-call]"), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.4 });
        sc("activity-open", "+=0.6");
        tl.to(toasts, { opacity: 0, x: -30, stagger: 0.08, duration: 0.3 }, "+=2.2");
        tl.to(q("[data-call]"), { opacity: 0, duration: 0.3 }, "<");
      }}
      build={(tl, q) => {
        TOASTS.forEach((_, i) => {
          const [card] = q(`[data-toast="${i}"]`);
          tl.from(card, { y: 60, opacity: 0, scale: 0.92, duration: 0.4 }, i ? "+=0.15" : undefined);
        });
        tl.from(q("[data-call]"), { opacity: 0, y: 20, duration: 0.4 });
        tl.to({}, { duration: 0.3 });
        tl.addLabel("s:activity-open");
        tl.to(q("[data-toast]"), { opacity: 0.3, duration: 0.4 });
        tl.from(q("[data-activity-note]"), { opacity: 0, y: 16, duration: 0.4 });
      }}
    >
      <div data-mobile className="absolute top-[4%] right-0 left-0 mx-auto max-w-[460px] space-y-3">
        {TOASTS.map((t, i) => (
          <div key={t.app} data-toast={i} className="flex items-center gap-3.5 rounded-[18px] bg-[#1b1b22]/95 p-3.5 shadow-[0_24px_50px_-20px_rgb(0_0_0/0.9),0_0_0_1px_rgb(255_255_255/0.08)]" style={{ marginLeft: i % 2 ? 36 : 0 }}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] text-[16px] font-bold text-white" style={{ background: t.tint }}>
              {t.app[0]}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between text-[12px] text-ink-3">
                {t.app}
                <span>now</span>
              </span>
              <span className="block truncate text-[14px] font-semibold text-ink">{t.title}</span>
              <span className="block truncate text-[13px] text-ink-2">{t.body}</span>
            </span>
          </div>
        ))}
        <div data-call className="flex items-center gap-2.5 rounded-full bg-mint/12 px-4 py-2.5 text-[13px] text-mint ring-1 ring-mint/25">
          <span className="h-2 w-2 animate-pulse rounded-full bg-mint" /> On a call in Teams · mic on
        </div>
      </div>
      <div data-activity-note className="absolute bottom-0 left-0 max-w-[360px] text-[13.5px] leading-snug text-ink-3">
        <span className="font-semibold text-ink">They're all in the notch now,</span> grouped by app, until you clear them.
      </div>
    </Chapter>
  );
}

// ───────────────────────── 08 · teleprompter ─────────────────────────

function PrompterChapter() {
  return (
    <Chapter
      n="11"
      guide="Read your script right under your webcam while you talk. Nobody can tell!"
      guidePose="happy"
      kicker="Teleprompter"
      color="#5ec3ff"
      length={1.5}
      from="prompter"
      title={
        <>
          Read your notes. <Serif>Look them in the eye.</Serif>
        </>
      }
      body="Your script scrolls right under the webcam, so you read while looking at the camera. It can follow your voice, waits when you pause, and is hidden from screen sharing so only you see it."
      tryIt="It's running in the notch right now"
      mobile={(tl, q, sc) => {
        // The notch stays a small pill here: on a phone the script strip lives in the call, under the camera.
        sc("idle");
        tl.fromTo(q("[data-tile]"), { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, stagger: 0.12, duration: 0.4 });
        tl.fromTo(q("[data-gaze]"), { scale: 1 }, { scale: 1.07, duration: 0.35, yoyo: true, repeat: 5, ease: "sine.inOut" });
      }}
      build={(tl, q) => {
        tl.from(q("[data-call-win]"), { y: 90, opacity: 0, duration: 0.6 });
        tl.from(q("[data-tile]"), { opacity: 0, scale: 0.9, stagger: 0.08, duration: 0.35 });
        tl.from(q("[data-gaze]"), { opacity: 0, duration: 0.4 });
        tl.from(q("[data-prompter-note]"), { opacity: 0, y: 16, duration: 0.4 });
      }}
    >
      <Win data-call-win data-mobile title="Monday update · Teams" icon={<Video size={13} className="text-[#7b83eb]" />} className="top-[6%] left-0 w-full max-w-[620px]">
        <div className="grid grid-cols-2 gap-2 p-3">
          <div data-tile className="relative col-span-2 grid h-[clamp(130px,24vh,220px)] place-items-center overflow-hidden rounded-[12px] bg-gradient-to-br from-[#2a2f4a] to-[#141623] max-lg:h-[220px]">
            {/* you, looking straight into the camera */}
            <div className="flex flex-col items-center">
              <div className="h-20 w-20 rounded-full bg-gradient-to-b from-[#f2c7a5] to-[#d9a07c]" />
              <div className="-mt-1 h-16 w-36 rounded-t-[60px] bg-[#3b4a7a]" />
            </div>
            {/* phones: the teleprompter strip, scrolling under the camera (desktop uses the real notch) */}
            <div data-phone-prompter aria-hidden className="absolute top-0 left-1/2 hidden h-[74px] w-[250px] -translate-x-1/2 overflow-hidden rounded-b-[20px] bg-black px-4 pt-3 text-center shadow-[0_12px_30px_-8px_rgb(0_0_0/0.8)] [mask-image:linear-gradient(to_bottom,transparent,black_28%,black_72%,transparent)]">
              <div className="prompter-scroll text-[13px] leading-[22px] font-medium text-ink">
                <p>Today I want to walk you through the launch plan,</p>
                <p>what we shipped this week, and what comes next.</p>
                <p>First, the beta opens on Monday.</p>
                <p>Second, the website is live.</p>
                <p>And third, we have a cat. Hi everyone, thanks for joining.</p>
                <p>Today I want to walk you through the launch plan,</p>
              </div>
            </div>
            <span data-gaze className="absolute right-3 bottom-2 flex items-center gap-1.5 rounded-full bg-mint/15 px-3 py-1 text-[12px] font-medium text-mint ring-1 ring-mint/30">
              <Eye size={13} /> Eyes on the camera
            </span>
            <span className="absolute bottom-2 left-3 rounded-md bg-black/50 px-2 py-0.5 text-[11.5px] text-white">You</span>
          </div>
          {["Priya", "Arjun"].map((n, i) => (
            <div key={n} data-tile className="relative grid h-[clamp(64px,12vh,110px)] place-items-center rounded-[12px] max-lg:h-[110px]" style={{ background: i ? "#1f2a24" : "#2a1f2a" }}>
              <span className="grid h-12 w-12 place-items-center rounded-full bg-white/10 text-[16px] font-semibold text-ink">{n[0]}</span>
              <span className="absolute bottom-2 left-3 rounded-md bg-black/50 px-2 py-0.5 text-[11.5px] text-white">{n}</span>
            </div>
          ))}
        </div>
      </Win>
      <div data-prompter-note className="absolute right-0 bottom-0 max-w-[340px] text-[13.5px] leading-snug text-ink-3">
        <span className="font-semibold text-ink">Look up.</span> That strip is the real teleprompter, reading your script while the call sees you looking at them.
      </div>
    </Chapter>
  );
}

export function Story() {
  return (
    <div id="scenes" className="relative">
      <MusicChapter />
      <ClipChapter />
      <LinesChapter />
      <StashChapter />
      <FilesChapter />
      <PhoneChapter />
      <AgentChapter />
      <PlanChapter />
      <ActivityChapter />
      <FocusChapter />
      <PrompterChapter />
    </div>
  );
}


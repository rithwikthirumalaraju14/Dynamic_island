import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Heart, ShieldCheck } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { gsap, useGSAP } from "../motion";
import { useSectionScene } from "../useSectionScene";
import { DownloadCount } from "../downloads";
import { DownloadButton, FEEDBACK_URL, Heading, RELEASES_URL, Reveal, Serif, SPONSOR_URL, SponsorLink, WindowsLogo, cx } from "../ui";

// ───────────────────────── download ─────────────────────────

/** A walkthrough of the "Windows protected your PC" box, so it doesn't scare anyone off. */
function SmartScreenGuide() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % 3), 2600);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="grid items-center gap-8 md:grid-cols-[1fr_1.1fr]">
      <ol className="space-y-4">
        {[
          ["Open the installer", "Run My-Island-Setup.exe from your downloads."],
          ["If Windows warns you, click “More info”", "Windows SmartScreen shows this for new apps it hasn't seen many people install yet."],
          ["Then click “Run anyway”", "That's it. It installs just for you and opens on its own."],
        ].map(([title, body], i) => (
          <li key={title} className={cx("flex gap-4 rounded-[20px] p-4 transition-colors duration-500", step === i ? "bg-white/[0.06]" : "")}>
            <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-full text-[14px] font-semibold transition-colors duration-500", step === i ? "bg-white text-black" : "bg-white/[0.08] text-ink-2")}>{i + 1}</span>
            <span>
              <span className="block text-[15.5px] font-semibold">{title}</span>
              <span className="mt-1 block text-[14px] leading-relaxed text-ink-2">{body}</span>
            </span>
          </li>
        ))}
      </ol>
      {/* An illustration of the warning (not a screenshot). */}
      <div aria-hidden className="relative overflow-hidden rounded-[14px] bg-[#1d3c74] p-7 text-white shadow-[0_40px_80px_-30px_rgb(0_0_0/0.9)]">
        <div className="text-[22px] leading-tight font-semibold">Windows protected your PC</div>
        <p className="mt-3 text-[13.5px] leading-relaxed text-white/85">Microsoft Defender SmartScreen prevented an unrecognised app from starting. Running this app might put your PC at risk.</p>
        <span className={cx("mt-2 inline-block rounded px-1 text-[13.5px] underline transition-all duration-500", step === 1 ? "bg-white/25 ring-2 ring-white" : "")}>More info</span>
        <AnimatePresence>
          {step === 2 && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden text-[13px] text-white/85">
              <div className="mt-3">App: My-Island-Setup.exe</div>
              <div>Publisher: Unknown publisher</div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="mt-8 flex justify-end gap-2">
          <span className={cx("rounded border border-white/60 px-5 py-1.5 text-[13.5px] transition-all duration-500", step === 2 ? "bg-white text-[#1d3c74] ring-4 ring-white/40" : "opacity-50")}>Run anyway</span>
          <span className="rounded border border-white/60 px-5 py-1.5 text-[13.5px]">Don't run</span>
        </div>
      </div>
    </div>
  );
}

export function Download() {
  const root = useSectionScene<HTMLElement>("download", "download");
  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // A notch-sized island stretches into the big card; then its content fades up.
        const tl = gsap.timeline({ scrollTrigger: { trigger: q("[data-big]")[0], start: "top 92%", end: "top 30%", scrub: 0.8 } });
        tl.fromTo(q("[data-big]"), { clipPath: "inset(0% 40% 92% 40% round 22px)" }, { clipPath: "inset(0% 0% 0% 0% round 40px)", ease: "power2.inOut" }).from(q("[data-big-in]"), { opacity: 0, y: 30, stagger: 0.08, ease: "power2.out" }, 0.45);
      });
    },
    { scope: root },
  );
  return (
    <section ref={root} id="download" data-guide="Ready? It's free. Install it and I'll be waiting for you in the notch!" data-guide-pose="love" className="relative scroll-mt-10 overflow-hidden px-6 py-28">
      <div aria-hidden className="pointer-events-none absolute top-1/3 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-violet/20 blur-[120px]" />
      <div className="relative mx-auto max-w-[1080px]">
        <div data-big className="relative overflow-hidden rounded-[40px] bg-island px-6 py-20 text-center shadow-[0_60px_120px_-40px_rgb(0_0_0/0.9),inset_0_1px_0_rgb(255_255_255/0.07),0_0_0_1px_rgb(255_255_255/0.06)]">
          <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[70%] -translate-x-1/2 rounded-full bg-violet/25 blur-[90px]" />
          <div className="relative">
          <div data-big-in className="mx-auto mb-8 h-20 w-20 overflow-hidden rounded-[22px] shadow-[0_24px_60px_-20px_rgb(139_123_255/0.8)]">
            <img src="/icon.png" alt="My Island" className="h-full w-full" />
          </div>
          <div data-big-in>
            <Heading className="mx-auto max-w-[760px]">
              Give your screen <Serif>a little island.</Serif>
            </Heading>
          </div>
          <p data-big-in className="mx-auto mt-6 max-w-[520px] text-[17px] text-ink-2">Free while in beta. Windows 10 (2004 or newer) and Windows 11.</p>
          <div data-big-in className="mt-10 flex flex-col items-center gap-4">
            <DownloadButton />
            <a href={RELEASES_URL} className="text-[13.5px] text-ink-3 underline-offset-4 hover:text-ink hover:underline">
              All versions and what changed
            </a>
            <DownloadCount before="Downloaded " label="times so far" className="text-[13px] text-ink-3" />
            <SponsorLink className="mt-2" label="Enjoying it? Sponsor My Island" />
          </div>
          </div>
        </div>
        <Reveal delay={0.1} className="mt-24">
          <div className="glass rounded-[32px] p-7 md:p-10">
            <div className="mb-8 flex items-center gap-3">
              <ShieldCheck size={20} className="text-mint" />
              <span className="text-[18px] font-semibold">A heads-up about the Windows warning</span>
            </div>
            <SmartScreenGuide />
          </div>
        </Reveal>
      </div>
    </section>
  );
}

// ───────────────────────── questions ─────────────────────────

const FAQ: [string, ReactNode][] = [
  ["Is it free?", "Yes. Everything is free during the beta. After the beta the essentials stay free, and we may add an optional Pro with extras."],
  ["Why does Windows warn me when I install it?", "My Island is new, and Windows SmartScreen warns about any app it hasn't seen many people install yet, especially ones without a paid publisher certificate. Click “More info”, then “Run anyway”. The warning fades as more people install it."],
  ["What does it collect about me?", "Nothing. There's no account, no ads and no analytics. Your notes, clipboard history and tasks are stored only on your PC. It goes online to check for updates, and to fetch link previews if you leave them on."],
  ["Will it slow my PC down?", "It's built with Rust and the Edge engine that's already part of Windows. In our tests it rests at around 150 MB of memory and hands memory back while the notch is closed. It also hides itself for fullscreen games."],
  ["Which coding agents work with it?", "Claude Code, Codex, Copilot CLI, Cursor, Gemini CLI, Antigravity, Windsurf, ZCode and OpenCode, with one-click setup. Anything else can post to a local endpoint."],
  ["Which music apps work?", "Anything that shows in Windows' own media controls: Spotify, YouTube and other sites in your browser, Apple Music, VLC and more."],
  ["Does it work with several monitors?", "Yes. Choose which display the island lives on in Settings."],
  ["How do I remove it?", "Windows Settings → Apps → Installed apps → My Island → Uninstall."],
  ["Is there a Mac version?", "Not for now. My Island is made for Windows."],
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  const ref = useSectionScene<HTMLElement>("faq", "idle");
  return (
    <section ref={ref} data-guide="Got questions? Here are the answers." data-guide-pose="curious" className="px-6 py-28">
      <div className="mx-auto max-w-[820px]">
        <Reveal>
          <Heading>Questions</Heading>
        </Reveal>
        <div className="mt-10 divide-y divide-white/[0.07] border-y border-white/[0.07]">
          {FAQ.map(([q, a], i) => (
            <div key={q}>
              <button onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center justify-between gap-6 py-5 text-left text-[17px] font-medium" aria-expanded={open === i}>
                {q}
                <motion.span animate={{ rotate: open === i ? 180 : 0 }} className="shrink-0 text-ink-3">
                  <ChevronDown size={18} />
                </motion.span>
              </button>
              <AnimatePresence initial={false}>
                {open === i && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
                    <p className="max-w-[680px] pb-6 text-[15.5px] leading-relaxed text-ink-2">{a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ───────────────────────── footer ─────────────────────────

export function Footer() {
  return (
    <footer className="border-t border-white/[0.06] px-6 py-12">
      <div className="mx-auto flex max-w-[1180px] flex-col items-center justify-between gap-6 md:flex-row">
        <div className="flex items-center gap-3">
          <img src="/icon.png" alt="" className="h-9 w-9 rounded-[10px]" />
          <div>
            <div className="text-[15px] font-semibold">My Island</div>
            <div className="text-[13px] text-ink-3">
              Powered by <span className="text-ink-2">The Grandeur Studio</span>
            </div>
          </div>
        </div>
        <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[14px] text-ink-3">
          <a href="#download" className="inline-flex items-center gap-1.5 hover:text-ink">
            <WindowsLogo size={12} /> Download
          </a>
          <a href={RELEASES_URL} className="hover:text-ink">
            Releases
          </a>
          <a href={FEEDBACK_URL} className="hover:text-ink">
            Send feedback
          </a>
          <a href={SPONSOR_URL} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 hover:text-ink">
            <Heart size={12} className="text-pink" fill="currentColor" fillOpacity={0.3} /> Sponsor
          </a>
        </nav>
        <div className="text-[13px] text-ink-4">© {new Date().getFullYear()} The Grandeur Studio</div>
      </div>
    </footer>
  );
}

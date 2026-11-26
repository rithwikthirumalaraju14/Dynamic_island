import { motion } from "motion/react";
import { Heart } from "lucide-react";
import type { ReactNode } from "react";

/** Always the newest installer: the release script uploads it under this fixed name. */
export const DOWNLOAD_URL = "https://github.com/Kousal29/my-island-releases/releases/latest/download/My-Island-Setup.exe";
export const RELEASES_URL = "https://github.com/Kousal29/my-island-releases/releases";
/** Where "Sponsor" goes. Turn on GitHub Sponsors for your account first (github.com/sponsors), or point this at Ko-fi / Buy Me a Coffee. */
export const SPONSOR_URL = "https://github.com/sponsors/Kousal29";
export const FEEDBACK_URL = "https://github.com/Kousal29/my-island-releases/issues/new?title=Feedback";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function WindowsLogo({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="currentColor">
      <rect x="0" y="0" width="7.4" height="7.4" rx="0.6" />
      <rect x="8.6" y="0" width="7.4" height="7.4" rx="0.6" />
      <rect x="0" y="8.6" width="7.4" height="7.4" rx="0.6" />
      <rect x="8.6" y="8.6" width="7.4" height="7.4" rx="0.6" />
    </svg>
  );
}

export function DownloadButton({ size = "lg", label = "Download for Windows" }: { size?: "md" | "lg"; label?: string }) {
  return (
    <motion.a
      href={DOWNLOAD_URL}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.97 }}
      className={cx(
        "group relative inline-flex items-center gap-2.5 rounded-full bg-ink font-semibold text-black shadow-[0_12px_40px_-12px_rgb(139_123_255/0.9)] transition-colors hover:bg-white",
        size === "lg" ? "h-13 px-7 text-[15.5px]" : "h-11 px-5 text-[14px]",
      )}
    >
      <WindowsLogo size={size === "lg" ? 16 : 14} />
      {label}
      <span className="pointer-events-none absolute inset-0 -z-10 rounded-full bg-violet opacity-0 blur-xl transition-opacity duration-300 group-hover:opacity-60" />
    </motion.a>
  );
}

/** Fades and lifts into place the first time it scrolls into view. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function Kicker({ children, color = "var(--color-violet)" }: { children: ReactNode; color?: string }) {
  return (
    <div className="mb-4 inline-flex items-center gap-2 text-[13px] font-medium tracking-wide text-ink-3">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color, boxShadow: `0 0 12px ${color}` }} />
      {children}
    </div>
  );
}

export function Heading({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cx("font-display text-[clamp(34px,4.6vw,60px)] leading-[1.02] font-semibold tracking-[-0.035em] text-balance", className)}>{children}</h2>;
}

/** An italic serif word inside a heading, for a little warmth. */
export const Serif = ({ children }: { children: ReactNode }) => <span className="font-serif font-normal tracking-[-0.01em] italic">{children}</span>;

/** A quiet "Sponsor" pill: the heart warms up on hover. */
export function SponsorLink({ className, label = "Sponsor My Island" }: { className?: string; label?: string }) {
  return (
    <a
      href={SPONSOR_URL}
      target="_blank"
      rel="noopener"
      className={cx("group inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-[13px] font-medium text-ink-2 transition-colors hover:border-pink/40 hover:bg-pink/10 hover:text-ink", className)}
    >
      <Heart size={14} className="text-pink transition-transform duration-300 group-hover:scale-125" fill="currentColor" fillOpacity={0.25} />
      {label}
    </a>
  );
}

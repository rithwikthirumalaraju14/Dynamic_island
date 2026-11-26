import { useSectionScene } from "../useSectionScene";

/** "Works with": an endless, quiet row of the apps and agents My Island talks to. */
const ITEMS = ["Spotify", "Claude Code", "YouTube", "Codex", "Microsoft Teams", "Cursor", "Apple Music", "Copilot CLI", "Outlook", "Gemini CLI", "VLC", "Windsurf", "Slack", "Antigravity", "Zoom", "OpenCode", "Google Meet", "ZCode"];

export function Marquee() {
  const row = [...ITEMS, ...ITEMS];
  const ref = useSectionScene<HTMLElement>("marquee", "idle");
  return (
    <section ref={ref} aria-label="Works with" className="relative border-y border-white/[0.06] py-7">
      <div className="mb-4 text-center text-[13px] text-ink-4">Works with the apps you already use</div>
      <div className="marquee overflow-hidden">
        <div className="marquee-track flex w-max gap-10 pr-10">
          {row.map((name, i) => (
            <span key={i} aria-hidden={i >= ITEMS.length} className="font-display text-[22px] font-semibold tracking-tight whitespace-nowrap text-ink-4 transition-colors hover:text-ink">
              {name}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

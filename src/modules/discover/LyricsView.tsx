/**
 * The words, in the player's right side. Synced lyrics follow the song: the line being sung is
 * bright and kept in the middle, the rest fade; click a line to jump there. Plain lyrics just
 * scroll. Lyrics come from LRCLIB.
 */
import { motion } from "motion/react";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx } from "../../lib/util";
import { findLyrics, lineAt, type Lyrics } from "../../music/lyrics";
import { playerTime, seek, useMusic } from "../../state/music";

export function LyricsView() {
  const current = useMusic((s) => s.current);
  const status = useMusic((s) => s.status);
  const [state, setState] = useState<{ key: string; lyrics: Lyrics | null; loading: boolean; error: string | null }>({ key: "", lyrics: null, loading: false, error: null });
  const [at, setAt] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  // Scrolling by hand pauses the follow for a few seconds.
  const userScroll = useRef(0);

  useEffect(() => {
    if (!current) return;
    let alive = true;
    setState({ key: current.key, lyrics: null, loading: true, error: null });
    findLyrics(current)
      .then((lyrics) => alive && setState({ key: current.key, lyrics, loading: false, error: null }))
      .catch(() => alive && setState({ key: current.key, lyrics: null, loading: false, error: "Couldn't reach the lyrics service." }));
    return () => {
      alive = false;
    };
  }, [current?.key]);

  const lines = state.lyrics?.synced ?? null;
  useEffect(() => {
    if (!lines?.length) return setAt(-1);
    const tick = () => setAt(lineAt(lines, playerTime().pos));
    tick();
    const id = setInterval(tick, status === "playing" ? 200 : 1000);
    return () => clearInterval(id);
  }, [lines, status]);

  // Keep the sung line in the middle.
  useEffect(() => {
    if (!lines?.length || Date.now() - userScroll.current < 3500) return;
    // Before the first line: the first line waits in the middle.
    const el = box.current?.querySelector<HTMLElement>(`[data-line="${Math.max(0, at)}"]`);
    const b = box.current;
    if (el && b) b.scrollTo({ top: el.offsetTop - b.clientHeight / 2 + el.clientHeight / 2, behavior: "smooth" });
  }, [at, lines]);

  const wrap = (body: React.ReactNode) => (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={box} onWheel={() => (userScroll.current = Date.now())} className="relative min-h-0 flex-1 overflow-y-auto px-2 [mask-image:linear-gradient(transparent,black_14%,black_86%,transparent)] [scrollbar-width:none]">
        {body}
      </div>
      <div className="px-2 pt-1 text-[9.5px] text-ink-4">Lyrics from LRCLIB</div>
    </div>
  );

  if (state.loading)
    return wrap(
      <div className="grid h-full place-items-center">
        <Loader2 size={16} className="animate-spin text-ink-4" />
      </div>,
    );
  if (state.error) return wrap(<div className="grid h-full place-items-center text-[11.5px] text-ink-3">{state.error}</div>);
  if (!state.lyrics) return wrap(<div className="grid h-full place-items-center text-center text-[11.5px] text-ink-3">No lyrics found for this song.</div>);
  if (lines && !lines.length && !state.lyrics.plain) return wrap(<div className="grid h-full place-items-center text-[11.5px] text-ink-3">♪ Instrumental</div>);

  if (lines?.length)
    return wrap(
      <div className="py-[40%]">
        {lines.map((l, i) => (
          <motion.button
            key={i}
            data-line={i}
            onClick={() => seek(l.at)}
            animate={{ opacity: i === at ? 1 : i < at ? 0.32 : 0.5, scale: i === at ? 1 : 0.97 }}
            transition={{ duration: 0.25 }}
            className={cx("block w-full origin-left py-1 text-left font-display text-[16px] leading-snug font-semibold", i === at ? "text-ink" : "text-ink-2 hover:opacity-80")}
          >
            {l.text || "♪"}
          </motion.button>
        ))}
      </div>,
    );

  return wrap(<div className="py-3 text-[13px] leading-relaxed whitespace-pre-line text-ink-2">{state.lyrics.plain}</div>);
}

/**
 * Where the YouTube player lives. It's mounted once for the whole app (so the music goes on when
 * the island closes or you switch tabs) and sits over the cover spot (<PlayerSlot>) whenever the
 * player screen shows one; otherwise it's parked out of view.
 */
import { useEffect, useRef } from "react";
import { YouTubePlayer } from "../../music/player";
import { attachPlayer, onPlayerError, onPlayerStatus } from "../../state/music";

let slot: HTMLElement | null = null;
const BASE_W = 640;
const BASE_H = 360;

/** The spot the player shows in. */
export function PlayerSlot({ className, size }: { className?: string; size: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    slot = ref.current;
    return () => {
      if (slot === ref.current) slot = null;
    };
  }, []);
  return <div ref={ref} className={className} style={{ width: size, height: size }} />;
}

export function PlayerHost() {
  const box = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  useEffect(() => {
    attachPlayer(new YouTubePlayer(mount.current!, { status: onPlayerStatus, error: onPlayerError }));
    // Follow the slot (it moves while the island animates). Cheap: one rect read a frame.
    let raf = 0;
    let lastKey = "";
    const follow = () => {
      raf = requestAnimationFrame(follow);
      const b = box.current;
      if (!b) return;
      const r = slot?.isConnected ? slot.getBoundingClientRect() : null;
      // Something on top of the spot (a sheet, a dialog, a menu)? The player lives above the
      // island, so it would show through: it steps aside and the cover underneath shows instead.
      // (The player doesn't take the mouse, so this sees what's really there.)
      const top = r && r.width > 0 ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      const covered = !!top && !slot!.contains(top);
      const visible = !!r && r.width > 0 && !covered;
      const key = visible ? `${Math.round(r!.left)},${Math.round(r!.top)},${Math.round(r!.width)},${Math.round(r!.height)}` : "off";
      if (key === lastKey) return;
      lastKey = key;
      // (Shrinking the player while it's hidden was tried, to get a lower picture quality: YouTube
      // ignores the size once a song plays, so it stays the same size.)
      if (visible) {
        Object.assign(b.style, { left: `${r!.left}px`, top: `${r!.top}px`, width: `${r!.width}px`, height: `${r!.height}px`, opacity: "1" });
        b.style.setProperty("--s", String(r!.height / BASE_H));
      } else Object.assign(b.style, { left: "-4000px", top: "0px", width: "320px", height: "180px", opacity: "0" });
    };
    follow();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div ref={box} aria-hidden className="pointer-events-none fixed z-[60] overflow-hidden rounded-2xl bg-black ring-1 ring-white/10" style={{ left: -4000, top: 0, width: 320, height: 180, opacity: 0 }}>
      {/*
        Laid out at 640×360 and scaled down to the box: YouTube picks the picture quality from the
        player's layout size, and at the box's real size (about 136px) that's a blurry 144p.
        16:9 cropped to a square: wider than the box, centred.
      */}
      <div ref={mount} className="absolute top-0 left-1/2 origin-top [&>iframe]:h-full [&>iframe]:w-full" style={{ width: BASE_W, height: BASE_H, transform: "translateX(-50%) scale(var(--s, 0.4))" }} />
    </div>
  );
}

import { useEffect, useRef } from "react";

/**
 * A tiny frame-rate meter for checking smoothness: add ?fps to the address. It shows the average
 * frames per second and the slowest frame over the last 4 seconds, and costs nothing otherwise.
 */
export function Fps() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let last = performance.now();
    let raf = 0;
    const frames: { t: number; dt: number }[] = [];
    const tick = (now: number) => {
      frames.push({ t: now, dt: now - last });
      last = now;
      while (frames.length && now - frames[0].t > 4000) frames.shift();
      if (frames.length > 10 && el.current) {
        const avg = 1000 / (frames.reduce((a, f) => a + f.dt, 0) / frames.length);
        const worst = Math.max(...frames.map((f) => f.dt));
        const slow = frames.filter((f) => f.dt > 24).length;
        el.current.textContent = `${avg.toFixed(0)} fps · worst ${worst.toFixed(0)} ms · ${slow} slow of ${frames.length}`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div ref={el} className="pointer-events-none fixed right-3 bottom-3 z-[200] rounded-md bg-black/80 px-2.5 py-1 font-mono text-[12px] text-mint" />;
}

export const fpsOn = () => typeof location !== "undefined" && new URLSearchParams(location.search).has("fps");

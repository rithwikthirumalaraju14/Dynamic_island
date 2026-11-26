import { lazy, Suspense, useEffect } from "react";
import { NotchFrame } from "./NotchFrame";
import { Welcome } from "./Welcome";
import { Guide } from "./Guide";
import { canDemo, send } from "./notch";
import { Hero } from "./sections/Hero";
import { Marquee } from "./sections/Marquee";
import { startSmoothScroll } from "./motion";
import { Footer } from "./sections/Rest";
import { Story } from "./sections/Story";
import { Fps, fpsOn } from "./Fps";

const Below = lazy(() => import("./Below"));

export function App() {
  useEffect(() => startSmoothScroll(), []);
  // Fetch the rest of the page as soon as the browser is idle, well before anyone scrolls to it.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 800));
    idle(() => void import("./Below"));
  }, []);
  // Copy any text on this page and it lands in the notch's clipboard, like on your PC.
  useEffect(() => {
    if (!canDemo()) return;
    const h = () => {
      const text = String(window.getSelection() ?? "").trim();
      if (text) send({ type: "clip", text: text.slice(0, 600), source: "Chrome" });
    };
    document.addEventListener("copy", h);
    return () => document.removeEventListener("copy", h);
  }, []);

  return (
    <>
      {fpsOn() && <Fps />}
      <NotchFrame />
      <Welcome />
      <Guide />
      <main>
        <Hero />
        <Marquee />
        <Story />
        <Suspense fallback={<div style={{ minHeight: "260vh" }} />}>
          <Below />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}

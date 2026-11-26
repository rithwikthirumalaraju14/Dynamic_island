import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./site.css";

// Every visit starts at the top, so the opening plays and the story runs in order.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
window.scrollTo(0, 0);

// PC or phone is decided when the page loads. If that changes while it's open (DevTools' device
// mode, a tablet's keyboard attached), load again so the right version shows.
const desktop = window.matchMedia("(min-width: 1024px) and (pointer: fine)");
const touch = window.matchMedia("(pointer: coarse)");
const startedAs = `${desktop.matches}${touch.matches}`;
const recheck = () => `${desktop.matches}${touch.matches}` !== startedAs && location.reload();
// (Older Safari only has addListener.)
for (const mq of [desktop, touch]) mq.addEventListener ? mq.addEventListener("change", recheck) : mq.addListener(recheck);

// A part of the page that loads later (after a new version went live) is missing: load the current version once.
window.addEventListener("vite:preloadError", () => {
  try {
    if (sessionStorage.getItem("island:reloaded")) return;
    sessionStorage.setItem("island:reloaded", "1");
  } catch {}
  location.reload();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

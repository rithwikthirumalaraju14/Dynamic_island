import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { BuddyApp } from "./buddy/BuddyApp";
import { AgentDockApp } from "./agents/AgentDock";
import { PickerApp } from "./picker/PickerApp";
import "./styles.css";
import { ErrorBoundary } from "./ui/ErrorBoundary";

// The island never needs the browser context menu.
window.addEventListener("contextmenu", (e) => {
  if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) e.preventDefault();
});

const isBuddy = window.location.hash === "#buddy";
const isDock = window.location.hash === "#agents";
const isPicker = window.location.hash === "#picker";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>{isBuddy ? <BuddyApp /> : isDock ? <AgentDockApp /> : isPicker ? <PickerApp /> : <App />}</ErrorBoundary>
  </StrictMode>,
);

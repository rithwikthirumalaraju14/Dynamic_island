/** Developer aid (Ctrl+Alt+Shift+K): visits every tutorial step and lists targets it can't find. */
import { LEVELS } from "./levels";
import { findTarget } from "./find";
import { startLevel, exitTour, resetTour } from "./engine";

export async function runTourCheck() {
  const missing: string[] = [];
  const total = LEVELS.reduce((n, l) => n + l.steps.length, 0);
  let n = 0;
  for (const l of LEVELS) {
    for (let i = 0; i < l.steps.length; i++) {
      const s = l.steps[i];
      startLevel(l.id, i);
      await new Promise((r) => setTimeout(r, 650));
      n++;
      if (s.target && !findTarget(s.target)) missing.push(`${l.id}#${i + 1}  ${s.target}`);
    }
  }
  exitTour();
  resetTour(); // visiting steps recorded progress; this was only a check
  const box = document.createElement("pre");
  box.style.cssText = "position:fixed;left:8px;top:60px;z-index:99999;max-height:420px;max-width:740px;overflow:auto;background:#000;color:#9f9;font:11px/1.35 monospace;padding:8px;border-radius:8px;white-space:pre-wrap";
  box.textContent = `${n}/${total} steps checked, ${missing.length} targets not found:\n` + missing.join("\n");
  box.onclick = () => box.remove();
  document.body.appendChild(box);
}

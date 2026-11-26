/**
 * Finds the thing a tutorial step points at. A target is one of:
 *   "tabbar"            an element carrying data-tour="tabbar"
 *   "css:button[title^='Library']"   any CSS selector
 *   "text:Customize^1"  the visible element whose own text is "Customize", then N parents up
 * Text targets keep working when markup shifts, as long as the label doesn't change.
 */
export function findTarget(spec: string): HTMLElement | null {
  try {
    if (spec.startsWith("css:")) return visible(document.querySelector<HTMLElement>(spec.slice(4)));
    if (spec.startsWith("text:")) {
      const [label, up] = spec.slice(5).split("^");
      const want = label.trim().toLowerCase();
      let hit: HTMLElement | null = null;
      // Prefer the current tab's content, so "Pet" means the button, not the tab.
      const scope = document.querySelector("[data-island-content]") ?? document.body;
      for (const el of Array.from(scope.querySelectorAll<HTMLElement>("button,span,div,label,a,p,h1,h2,h3,li,kbd,input"))) {
        if (el.closest("[data-tour-card]")) continue;
        const own = Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent ?? "")
          .join("")
          .trim()
          .toLowerCase();
        const ph = el instanceof HTMLInputElement ? el.placeholder.toLowerCase() : "";
        if ((own === want || (want.length > 3 && own.startsWith(want)) || (ph && ph.startsWith(want))) && visible(el)) {
          hit = el;
          break;
        }
      }
      for (let i = 0; hit && i < (Number(up) || 0); i++) hit = hit.parentElement;
      return hit;
    }
    return visible(document.querySelector<HTMLElement>(`[data-tour="${spec}"]`));
  } catch {
    return null;
  }
}

function visible(el: HTMLElement | null) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 1 && r.height > 1 ? el : null;
}

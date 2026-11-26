/**
 * Runs a tutorial level: opens the right tab, sets the step up, and keeps the island open
 * while it runs. The overlay (TourOverlay) draws whatever step this says is current.
 */
import { play } from "../lib/sound";
import { useIsland } from "../state/island";
import { petReact } from "../state/buddy";
import { toast } from "../state/toast";
import { useTour } from "../state/tour";
import { LEVELS, levelById } from "./levels";

let cleanup: (() => void) | undefined;
let holding = false;

function release() {
  cleanup?.();
  cleanup = undefined;
  if (holding) useIsland.getState().hold(-1);
  holding = false;
}

function show(levelId: string, step: number) {
  const level = levelById(levelId);
  const s = level?.steps[step];
  if (!level || !s) return;
  cleanup?.();
  cleanup = undefined;
  const island = useIsland.getState();
  if (s.settings) island.set({ settingsOpen: true, settingsSection: s.settings });
  else {
    island.set({ settingsOpen: false });
    if (s.tab) island.setActive(s.tab);
  }
  const { progress } = useTour.getState();
  useTour.setState({ running: { levelId, step }, progress: { ...progress, [levelId]: Math.max(progress[levelId] ?? 0, step) } });
  const undo = s.setup?.();
  if (typeof undo === "function") cleanup = undo;
}

export function startLevel(id: string, from = 0) {
  const level = levelById(id);
  if (!level) return;
  const island = useIsland.getState();
  island.expand(level.steps[0]?.tab ?? "learn", null, true);
  if (!holding) {
    island.hold(1);
    holding = true;
  }
  show(id, Math.min(from, level.steps.length - 1));
}

export function goStep(n: number) {
  const r = useTour.getState().running;
  if (!r) return;
  const level = levelById(r.levelId);
  if (!level) return;
  if (n >= level.steps.length) return finishLevel();
  show(r.levelId, Math.max(0, n));
}
export const nextStep = () => {
  const r = useTour.getState().running;
  if (r) goStep(r.step + 1);
};
export const prevStep = () => {
  const r = useTour.getState().running;
  if (r) goStep(r.step - 1);
};

/** Leave the tour (progress is kept, so the level can be resumed). */
export function exitTour() {
  release();
  useTour.setState({ running: null });
  useIsland.getState().set({ settingsOpen: false });
  useIsland.getState().setActive("learn");
}

export function finishLevel() {
  const r = useTour.getState().running;
  if (!r) return;
  const level = levelById(r.levelId);
  const t = useTour.getState();
  release();
  useTour.setState({
    running: null,
    done: t.done.includes(r.levelId) ? t.done : [...t.done, r.levelId],
    progress: { ...t.progress, [r.levelId]: level?.steps.length ?? 0 },
  });
  const island = useIsland.getState();
  island.set({ settingsOpen: false });
  island.setActive("learn");
  play("success");
  const left = LEVELS.filter((l) => !useTour.getState().done.includes(l.id)).length;
  petReact("proud", 2600, left ? "Level done!" : "You know it all!");
  toast(left ? `${level?.title} done · ${left} to go` : "You've finished every level 🎉");
}

export function resetTour() {
  release();
  useTour.setState({ running: null, progress: {}, done: [] });
}

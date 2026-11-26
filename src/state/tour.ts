/**
 * Tutorial progress: which levels you've finished and where you are in the one running now.
 * The levels themselves (their steps, targets and "try it" checks) live in tour/levels.tsx.
 */
import { create } from "zustand";
import { persist } from "../lib/persist";

/**
 * First-run flow: welcome (offer the tour) → tour (level 1 running) → pet (pick and name a pet)
 * → done. See onboarding/Onboarding.tsx.
 */
export type OnboardingStage = "welcome" | "tour" | "pet" | "notch" | "done";

interface TourState {
  /** The level being shown, and the step within it; null when no tour is running. */
  running: { levelId: string; step: number } | null;
  /** levelId → the furthest step reached (0-based); a finished level stores its step count. */
  progress: Record<string, number>;
  /** Levels completed at least once. */
  done: string[];
  /** Set once the welcome offer has been shown, so it never nags. */
  offered: boolean;
  onboarding: OnboardingStage;
  set: (p: Partial<TourState>) => void;
}

export const useTour = create<TourState>((set) => ({
  running: null,
  progress: {},
  done: [],
  offered: false,
  onboarding: "welcome",
  set: (p) => set(p),
}));

export const hydrateTour = () =>
  persist(useTour, {
    key: "tour",
    version: 1,
    pick: (s) => ({ progress: s.progress, done: s.done, offered: s.offered, onboarding: s.onboarding }),
    apply: (d) => d,
  });

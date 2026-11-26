/**
 * One set of feelings for every face: the eyes on the closed notch, the face in the open
 * island's header, and the pet. Something you do (liking a song, skipping one, starting a
 * playlist…) shows on all of them at once, so they're always in step.
 */
import type { CSSProperties } from "react";
import { create } from "zustand";
import type { Mood } from "../island/LivingEyes";
import { petReact } from "./buddy";
import type { Pose } from "./pet";

export const useFace = create<{ mood: Mood | null; until: number }>(() => ({ mood: null, until: 0 }));

/** The feeling showing right now (null: each face does its own thing). */
export const useFaceMood = () => useFace((s) => (s.mood && s.until > Date.now() ? s.mood : null));

let clear: ReturnType<typeof setTimeout> | undefined;

/** Every face shows `mood` for `ms`; the pet strikes `pose` (and says `bubble`, if given). */
export function faceReact(mood: Mood, ms = 1400, pose?: Pose, bubble?: string) {
  useFace.setState({ mood, until: Date.now() + ms });
  clearTimeout(clear);
  clear = setTimeout(() => useFace.setState({ mood: null, until: 0 }), ms);
  if (pose) petReact(pose, ms, bubble);
}

/** A face moving with the music: up and a touch bigger on each beat (0 when nothing plays). */
export const BEAT_STYLE: CSSProperties = {
  transform: "translateY(calc(var(--level, 0) * -3px)) scale(calc(1 + var(--level, 0) * 0.09))",
  transition: "transform 60ms linear",
};

import { motion } from "motion/react";
import { Check, GraduationCap, Play, RotateCcw } from "lucide-react";
import { cx } from "../../lib/util";
import { resetTour, startLevel } from "../../tour/engine";
import { LEVELS } from "../../tour/levels";
import type { Level } from "../../tour/types";
import { useTour } from "../../state/tour";
import { Ring, softSpring } from "../../ui/primitives";
import type { IslandModule } from "../types";

const GROUPS: Level["group"][] = ["Start here", "Tabs", "Agents", "Pets", "Settings"];

function LevelRow({ level, n, status, at }: { level: Level; n: number; status: "new" | "started" | "done"; at: number }) {
  const Icon = level.icon;
  const total = level.steps.length;
  return (
    <motion.button
      layout="position"
      whileTap={{ scale: 0.985 }}
      onClick={() => startLevel(level.id, status === "started" ? at : 0)}
      className="group flex w-full items-center gap-2.5 rounded-xl bg-white/[0.04] px-2.5 py-2 text-left ring-1 ring-white/[0.04] transition-colors hover:bg-white/[0.08]"
    >
      <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-full", status === "done" ? "bg-good/18 text-good" : "bg-white/8 text-ink-2")}>
        {status === "done" ? <Check size={15} strokeWidth={3} /> : <Icon size={15} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-1.5">
          <span className="tabular text-[10px] font-semibold text-ink-4">{String(n).padStart(2, "0")}</span>
          <span className="truncate text-[12.5px] font-semibold">{level.title}</span>
        </span>
        <span className="block truncate text-[11px] text-ink-3">{level.blurb}</span>
      </span>
      {status === "started" && (
        <span className="hidden shrink-0 items-center gap-1.5 text-[10.5px] text-ink-3 sm:flex">
          <span className="tabular">
            {at}/{total}
          </span>
        </span>
      )}
      <span
        className={cx(
          "flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors",
          status === "done" ? "bg-white/8 text-ink-2 group-hover:bg-white/14" : "bg-ink text-black group-hover:bg-white",
        )}
      >
        {status === "done" ? (
          <>
            <RotateCcw size={11} /> Replay
          </>
        ) : (
          <>
            <Play size={10} fill="currentColor" /> {status === "started" ? "Resume" : "Start"}
          </>
        )}
      </span>
    </motion.button>
  );
}

/** Dev-only extras stay hidden unless you opt in: run localStorage.setItem("island:devtools", "1") in the dev console. */
const devToolsOn = () => {
  try {
    return localStorage.getItem("island:devtools") === "1";
  } catch {
    return false;
  }
};

function LearnView() {
  const { progress, done } = useTour();
  const nextUp = LEVELS.find((l) => !done.includes(l.id)) ?? null;
  const statusOf = (l: Level) => (done.includes(l.id) ? "done" : (progress[l.id] ?? 0) > 0 ? "started" : "new");
  return (
    <div className="flex h-full gap-3">
      <div className="flex w-[190px] shrink-0 flex-col items-center justify-center rounded-2xl bg-white/[0.04] p-3 text-center ring-1 ring-white/[0.05]">
        <Ring value={done.length / LEVELS.length} size={74} stroke={6}>
          <span className="tabular text-[17px] font-semibold">
            {done.length}
            <span className="text-[11px] font-medium text-ink-4">/{LEVELS.length}</span>
          </span>
        </Ring>
        <div className="mt-2.5 text-[13px] font-semibold">{done.length === LEVELS.length ? "You know it all!" : done.length ? "Keep going" : "Learn My Island"}</div>
        <div className="mt-0.5 text-[11px] leading-snug text-ink-3">
          {done.length === LEVELS.length ? "Replay any level whenever you like." : "Short, hands-on levels: each one shows a tab and lets you try it."}
        </div>
        {nextUp && (
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={() => startLevel(nextUp.id, statusOf(nextUp) === "started" ? (progress[nextUp.id] ?? 0) : 0)}
            className="mt-3 flex h-8 items-center gap-1.5 rounded-full bg-ink px-4 text-[12px] font-semibold text-black hover:bg-white"
          >
            <Play size={11} fill="currentColor" /> {done.length || progress[nextUp.id] ? "Continue" : "Start level 1"}
          </motion.button>
        )}
        {import.meta.env.DEV && devToolsOn() && (
          <button onClick={() => void import("../../tour/devcheck").then((m) => m.runTourCheck())} className="mt-2 text-[10.5px] text-warn hover:underline">
            Dev: check every target
          </button>
        )}
        {(done.length > 0 || Object.keys(progress).length > 0) && (
          <button onClick={resetTour} className="mt-2 text-[10.5px] text-ink-4 hover:text-ink-2">
            Reset progress
          </button>
        )}
      </div>
      <div className="scroll fade-y -my-1 min-h-0 flex-1 space-y-3 py-1 pr-0.5">
        {GROUPS.map((g) => {
          const list = LEVELS.filter((l) => l.group === g);
          if (!list.length) return null;
          return (
            <motion.section key={g} layout transition={softSpring}>
              <div className="px-1 pb-1 text-[11px] font-semibold text-ink-3">{g}</div>
              <div className="space-y-1">
                {list.map((l) => (
                  <LevelRow key={l.id} level={l} n={LEVELS.indexOf(l) + 1} status={statusOf(l)} at={progress[l.id] ?? 0} />
                ))}
              </div>
            </motion.section>
          );
        })}
      </div>
    </div>
  );
}

export const learnModule: IslandModule = {
  id: "learn",
  title: "Learn",
  icon: GraduationCap,
  size: { w: 640, h: 400 },
  View: LearnView,
  description: "Level-by-level interactive tutorials for every tab, button and setting.",
};

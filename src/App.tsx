import { PlayerHost } from "./modules/discover/PlayerHost";
import { hydrateMusic, startMusicFeeds } from "./state/music";
import { startBeat } from "./state/beat";
import { motion } from "motion/react";
import { applyLineKeys } from "./state/shortcuts";
import { BatteryCharging, BatteryWarning, Check, ClipboardCheck, Eye, Files, PartyPopper, Phone, TimerReset } from "lucide-react";
import { useEffect, useState } from "react";
import { Island } from "./island/Island";
import { Tooltips } from "./ui/Tooltips";
import { ClipThumb } from "./ui/ClipThumb";
import { api, isTauri, on } from "./lib/bridge";
import { bus } from "./lib/bus";
import { extractAccent } from "./lib/color";
import { play } from "./lib/sound";
import { Pet } from "./pet/Pet";
import { showActivity } from "./state/activities";
import { useIsland } from "./state/island";
import { startLiveFeeds, useLive } from "./state/live";
import { hydratePet, react, startPetBrain, usePet } from "./state/pet";
import { ACCENTS, PANEL_ZOOM, hydrateSettings, useSettings } from "./state/settings";
import { hydrateStash, startClipImagePrune, useStash } from "./state/stash";
import { startOnboarding } from "./onboarding/Onboarding";
import { hydrateEntitlements, startEntitlements } from "./state/entitlements";
import { hydrateUpdates, startUpdateLoop } from "./state/updates";
import { hydrateTimer, startTimerLoop } from "./state/timer";
import { hydrateTodos } from "./state/todos";
import { hydrateWorkspaces } from "./state/workspaces";
import { toast } from "./state/toast";
import { BatteryGlyph } from "./modules/stats";
import { petReact, startBuddyBridge } from "./state/buddy";
import { hydrateAlerts, startAlertFeeds, startAlertSweeper } from "./state/alerts";
import { hydrateAgents, sessionSummary, startAgentSweeper, startStaleWatch } from "./state/agents";
import { agentProfile, hydrateAgentProfiles } from "./state/agentProfiles";
import { startAgentDockBridge } from "./state/agentDock";
import { hydratePrompter, startPrompterFeeds, usePrompter } from "./state/teleprompter";
import { AgentAvatar } from "./pet/AgentAvatar";
import { hydrateCalendar, startCalendarLoop } from "./state/calendar";
import { hydrateTour } from "./state/tour";
import { startDeviceWatch } from "./state/devices";
import { BatteryRing } from "./modules/bluetooth";
import { hydrateWellness, startWellnessLoop } from "./state/wellness";
import { hydrateWorkshop, startWorkshopFeeds } from "./state/workshop";
import { startLivingNotch } from "./island/LivingEyes";
import { hang } from "./state/clothesline";
import { hangClip } from "./state/clipline";
import { startKeepAwake } from "./state/awake";
import { hydrateColors, startColorFeeds } from "./state/colors";
import { startPhoneFeeds } from "./state/phone";
import { startLockKeys } from "./state/locks";
import { AlertIcon } from "./modules/alerts";
import { Marquee } from "./ui/primitives";

const pop = { initial: { scale: 0, rotate: -30 }, animate: { scale: 1, rotate: 0 }, transition: { type: "spring", stiffness: 600, damping: 14 } } as const;

function useAccent() {
  const accentName = useSettings((s) => s.accent);
  const useArt = useSettings((s) => s.useArtworkAccent);
  const art = useLive((s) => (s.media?.playing ? s.media.artwork : null));
  const [artAccent, setArtAccent] = useState<string | null>(null);
  useEffect(() => {
    if (!art || !useArt) return setArtAccent(null);
    let alive = true;
    void extractAccent(art).then((c) => alive && setArtAccent(c));
    return () => {
      alive = false;
    };
  }, [art, useArt]);
  const accent = artAccent ?? ACCENTS[accentName];
  useEffect(() => {
    document.documentElement.style.setProperty("--accent", accent);
  }, [accent]);
  // 0 → none, 55 → the default, 100 → about twice as strong.
  const glow = useSettings((s) => s.glowStrength ?? 55);
  useEffect(() => {
    document.documentElement.style.setProperty("--glow", String(glow / 55));
  }, [glow]);
}

function useBackendSync() {
  const { autohideFullscreen, clipboardCapture, clipboardImages, monitor, reduceMotion, mirrorNotifications, hidePetFromCapture, hideIslandFromCapture } = useSettings();
  useEffect(() => void api.setNotifyEnabled(mirrorNotifications), [mirrorNotifications]);
  const petEyesFollow = useSettings((s) => s.petEyesFollow);
  useEffect(() => void api.setBuddyLook(petEyesFollow), [petEyesFollow]);
  const livingNotch = useSettings((s) => s.livingNotch);
  useEffect(() => void api.setNotchLook(livingNotch), [livingNotch]);
  const placement = useSettings((s) => s.placement);
  useEffect(() => {
    // Where along the edge first, then the edge itself (which places the window).
    void api.setSidePos(useSettings.getState().sidePos ?? 0.5).then(() => api.setPlacement(placement ?? "top"));
  }, [placement]);
  // The teleprompter is always hidden from screen sharing while it runs: only you see your script.
  const prompting = usePrompter((p) => p.phase !== "idle");
  useEffect(() => void api.setCapturePrivacy(hidePetFromCapture, hideIslandFromCapture || prompting), [hidePetFromCapture, hideIslandFromCapture, prompting]);
  useEffect(() => void api.setAutohideFullscreen(autohideFullscreen), [autohideFullscreen]);
  useEffect(() => void api.setClipboardCapture(clipboardCapture), [clipboardCapture]);
  useEffect(() => void api.setClipboardImages(clipboardImages), [clipboardImages]);
  useEffect(() => void api.setMonitor(monitor), [monitor]);
  // The lines' shortcuts, as you set them (Settings → Hanging lines).
  const lineKeys = useSettings((s) => s.lineKeys);
  useEffect(() => void applyLineKeys(), [lineKeys?.shots, lineKeys?.clips, lineKeys?.both, lineKeys?.color]);
  // Panel size: fit the screen (null) or the zoom picked in Settings → Appearance.
  const panelSize = useSettings((s) => s.panelSize ?? "auto");
  useEffect(() => void api.setPanelScale(PANEL_ZOOM[panelSize] ?? null), [panelSize]);
  // The page is always 760×500 (or the 440×76 closed strip). If the window around it ends up
  // another size (a display-scale mix-up on some laptops), the panel gets cut off and clicks
  // fall through, so ask for a re-fit. A few tries a minute at most.
  useEffect(() => {
    if (!isTauri) return;
    let tries = 0;
    let t: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const near = (w: number, h: number) => Math.abs(window.innerWidth - w) <= 3 && Math.abs(window.innerHeight - h) <= 3;
        // (Wider than 760 is fine too: big lines stretch the window across the screen.)
        if (near(760, 500) || near(440, 76) || (window.innerWidth > 760 && Math.abs(window.innerHeight - 500) <= 3) || tries >= 3) return;
        tries++;
        void api.fitWindow();
      }, 700);
    };
    check();
    window.addEventListener("resize", check);
    const calm = setInterval(() => (tries = 0), 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(calm);
      window.removeEventListener("resize", check);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.reduceMotion = String(reduceMotion);
  }, [reduceMotion]);
}

/** Routes app events into short-lived collapsed-island activities. */
function wireActivities() {
  const offs = [
    bus.on("todo:completed", ({ title }) =>
      showActivity({
        id: "todo-done",
        priority: 75,
        opens: "todos",
        ttl: 2200,
        width: 270,
        left: (
          <motion.span {...pop} className="grid h-5 w-5 place-items-center rounded-full bg-good text-black">
            <Check size={12} strokeWidth={3.5} />
          </motion.span>
        ),
        center: <span className="max-w-[170px] truncate text-[12px] font-medium text-ink-2 line-through decoration-ink-3">{title}</span>,
        right: useSettings.getState().petEnabled ? <Pet size={30} variant="head" interactive={false} showBubble={false} still /> : undefined,
      }),
    ),
    bus.on("timer:done", ({ label }) =>
      showActivity({
        id: "timer-done",
        priority: 95,
        opens: "timer",
        ttl: 7000,
        width: 280,
        left: (
          <motion.span animate={{ rotate: [0, -18, 18, -12, 12, 0] }} transition={{ duration: 0.7, repeat: 4 }} className="text-[var(--accent-ink)]">
            <TimerReset size={17} />
          </motion.span>
        ),
        center: <span className="text-[12px] font-semibold">{label} complete</span>,
        right: <span className="text-[11px] text-ink-3">tap to continue</span>,
      }),
    ),
    bus.on("battery:plugged", ({ percent }) => {
      const b = useLive.getState().stats?.battery;
      showActivity({
        id: "battery",
        priority: 80,
        ttl: 2600,
        width: 230,
        left: <BatteryCharging size={17} className="text-good" />,
        center: <span className="text-[12px] font-medium text-ink-2">Charging</span>,
        right: b ? (
          <span className="flex items-center gap-1.5">
            <span className="tabular text-[12px] font-semibold text-good">{percent}%</span>
            <BatteryGlyph b={{ ...b, charging: true }} width={22} />
          </span>
        ) : null,
      });
    }),
    bus.on("battery:low", ({ percent }) =>
      showActivity({
        id: "battery",
        priority: 85,
        ttl: 5000,
        width: 240,
        left: (
          <motion.span animate={{ opacity: [1, 0.4, 1] }} transition={{ duration: 1, repeat: Infinity }}>
            <BatteryWarning size={17} className="text-bad" />
          </motion.span>
        ),
        center: <span className="text-[12px] font-medium text-ink-2">Low battery</span>,
        right: <span className="tabular text-[12px] font-semibold text-bad">{percent}%</span>,
      }),
    ),
    bus.on("pet:levelup", ({ level }) =>
      showActivity({
        id: "levelup",
        priority: 90,
        ttl: 3200,
        width: 280,
        left: (
          <motion.span {...pop} className="text-warn">
            <PartyPopper size={16} />
          </motion.span>
        ),
        center: (
          <span className="text-[12px] font-semibold">
            {usePet.getState().name} reached level {level}!
          </span>
        ),
        right: useSettings.getState().petEnabled ? <Pet size={30} variant="head" interactive={false} showBubble={false} still /> : undefined,
      }),
    ),
  ];
  return () => offs.forEach((f) => f());
}

function wireClipboard() {
  return on("clipboard://changed", ({ text, files, image, source, sourceIcon }) => {
    const src = { source: source ?? undefined, sourceIcon: sourceIcon ?? undefined };
    if (image) {
      const item = useStash.getState().addImageClip(image, src);
      // A screenshot: hang it on the Clothesline (the pet comes to look).
      const st = useSettings.getState();
      if (st.clothesline && useIsland.getState().mode !== "expanded") {
        hang(item.id, st.clotheslineMs);
        if (st.petEnabled) petReact("curious", 1600);
        return;
      }
      showActivity({
        id: "clip",
        priority: 70,
        opens: "clipboard",
        ttl: 1800,
        width: 250,
        left: (
          <motion.span {...pop} className="block h-6 w-6 overflow-hidden rounded-md ring-1 ring-white/15">
            <ClipThumb path={item.clip.image!.path} className="h-full w-full object-cover" />
          </motion.span>
        ),
        center: <span className="text-[11.5px] text-ink-3">Image · {image.width}×{image.height}</span>,
        right: <span className="text-[10.5px] font-semibold text-ink-2">Saved</span>,
      });
    } else if (text) {
      const item = useStash.getState().addClip(text, src);
      if (!item) return;
      bus.emit("clip:copied", { text });
      // Settings → Hanging lines → "Drop down when I copy": it hangs on the clipboard line instead.
      if (useSettings.getState().clipLineOnCopy && useIsland.getState().mode !== "expanded") return hangClip(item.id, 5000);
      showActivity({
        id: "clip",
        priority: 70,
        opens: "clipboard",
        ttl: 1500,
        width: 250,
        left: (
          <motion.span {...pop}>
            <ClipboardCheck size={15} className="text-[var(--accent-ink)]" />
          </motion.span>
        ),
        center: <span className="max-w-[160px] truncate text-[11.5px] text-ink-3">{text.trim().replace(/\s+/g, " ")}</span>,
        right: <span className="text-[10.5px] font-semibold text-ink-2">Saved</span>,
      });
    } else if (files.length) {
      showActivity({
        id: "clip-files",
        priority: 70,
        ttl: 4000,
        width: 270,
        left: <Files size={15} className="text-[var(--accent-ink)]" />,
        center: (
          <span className="text-[11.5px] text-ink-2">
            {files.length} file{files.length > 1 ? "s" : ""} copied
          </span>
        ),
        right: (
          <button
            onClick={async (e) => {
              e.stopPropagation();
              const n = await useStash.getState().addFiles(files);
              toast(n ? `Saved ${n} file${n > 1 ? "s" : ""} to Library` : "Already in your Library");
              play("pop");
            }}
            className="rounded-full bg-ink px-2 py-0.5 text-[10.5px] font-semibold text-black"
          >
            Library
          </button>
        ),
      });
    }
  });
}

/** Notifications, calls and agent events → live activities in the pill + pet reactions. */
function wireAlerts() {
  const two = (title: string, body: string) => (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="truncate text-[11.5px] font-semibold text-ink">{title}</span>
      {body && <Marquee text={body.replace(/\s+/g, " ")} className="max-w-[200px] text-[10.5px] text-ink-3" />}
    </span>
  );
  return startAlertFeeds({
    shouldMirror: () => useSettings.getState().mirrorNotifications,
    onToast: (t, a) => {
      const call = t.kind === "call";
      showActivity({
        id: "toast",
        priority: call ? 96 : 82,
        ttl: call ? 20000 : 6000,
        width: 340,
        opens: "alerts",
        left: (
          <motion.span {...pop} className="flex">
            {call ? (
              <motion.span animate={{ rotate: [0, -14, 14, -10, 10, 0] }} transition={{ duration: 0.7, repeat: Infinity, repeatDelay: 0.6 }} className="grid h-6 w-6 place-items-center rounded-full bg-good text-black">
                <Phone size={12} />
              </motion.span>
            ) : (
              <AlertIcon a={a} size={22} />
            )}
          </motion.span>
        ),
        center: two(t.title, t.body),
        right: <span className="max-w-[70px] truncate text-[10px] text-ink-4">{t.app}</span>,
      });
      if (call) react("curious", 2000, "Incoming call!");
    },
    onAgent: (e, _a, session) => {
      // Agents set to "quiet" on the Agents page still log history, but stay out of the notch.
      const agent = agentProfile(e.source);
      if (agent.quiet) return;
      if (e.kind === "attention") {
        // Stays in the pill (live session view) until the agent continues.
        play("chime");
        petReact("curious", 2400, "Needs you!");
        return;
      }
      if (e.kind === "done") {
        play("success");
        petReact("proud", 2600, "All done!");
        const files = session?.files.slice(0, 3).join(", ");
        showActivity({
          id: `agent-done-${e.session}`,
          priority: 88,
          ttl: 12000,
          width: 390,
          opens: "agents",
          // The agent's own pet, beaming.
          left: (
            <motion.span {...pop} className="grid place-items-center">
              <AgentAvatar pet={agent.pet} color={agent.color} state="done" size={26} />
            </motion.span>
          ),
          center: (
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-[11.5px] font-semibold text-ink">
                {agent.name} finished{e.project ? ` · ${e.project}` : ""}
              </span>
              <span className="truncate text-[10.5px] text-ink-3">{[session ? sessionSummary(session) : "", files, !session || !sessionSummary(session) ? e.body || "All done" : ""].filter(Boolean).join(" · ")}</span>
            </span>
          ),
        });
        return;
      }
      if (e.kind === "info") {
        showActivity({
          id: "agent",
          priority: 84,
          ttl: 9000,
          width: 360,
          opens: "agents",
          left: (
            <motion.span {...pop} className="grid place-items-center">
              <AgentAvatar pet={agent.pet} color={agent.color} size={24} />
            </motion.span>
          ),
          center: two(`${agent.name}${e.project ? ` · ${e.project}` : ""}`, e.body || e.title),
        });
      }
    },
    onAsk: (a) => {
      // Something needs your OK: chime, and the pet perks up.
      if (agentProfile(a.source).quiet) return;
      play("chime");
      petReact("curious", 2400, a.kind === "question" ? "A question for you!" : "Needs your OK!");
    },
    onCall: (c, prev) => {
      if (c.active && c.meeting && !prev) play("pop");
    },
  });
}

function wireWellness() {
  return startWellnessLoop(
    (r) => {
      play("chime");
      if (r === "water") petReact("eat", 2400, "Water break?");
      else if (r === "eyes") petReact("curious", 2400, "Rest your eyes?");
      else petReact("excited", 2400, "Stretch time!");
    },
    () => {
      play("success");
      petReact("happy", 2000, "Refreshed!");
      showActivity({
        id: "eyes-done",
        priority: 80,
        ttl: 2200,
        width: 220,
        left: <Eye size={15} className="text-[#cdb8ff]" />,
        center: <span className="text-[12px] font-medium text-ink-2">Eyes rested</span>,
      });
    },
    (c) => {
      play("chime");
      petReact("curious", 2400, c.title);
    },
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.shiftKey && e.key.toLowerCase() === "k") void import("./tour/devcheck").then((m) => m.runTourCheck());
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  useAccent();
  useBackendSync();

  useEffect(() => {
    let cleanup: (() => void)[] = [];
    let cancelled = false;
    void Promise.allSettled([hydrateWorkspaces(), hydrateSettings(), hydrateTodos(), hydrateStash(), hydratePet(), hydrateTimer(), hydrateAlerts(), hydrateWellness(), hydrateAgents(), hydrateAgentProfiles(), hydratePrompter(), hydrateCalendar(), hydrateTour(), hydrateEntitlements(), hydrateUpdates(), hydrateWorkshop(), hydrateColors(), hydrateMusic()]).then(() => {
      if (cancelled) return;
      cleanup = [startLiveFeeds(), startPetBrain(), startTimerLoop(), wireActivities(), wireClipboard(), startBuddyBridge(), wireAlerts(), wireWellness(), startAgentSweeper(), startStaleWatch(), startAlertSweeper(), startAgentDockBridge(), startPrompterFeeds(), startClipImagePrune(), startOnboarding(), startEntitlements(), startUpdateLoop(), startWorkshopFeeds(), startLivingNotch(), startKeepAwake(), startColorFeeds(), startMusicFeeds(), startBeat(), startPhoneFeeds(), startLockKeys(),
        startDeviceWatch((d) => {
          play("chime");
          petReact("curious", 2400, `${d.name} is low`);
          showActivity({
            id: `bt-low-${d.name}`,
            priority: 84,
            ttl: 8000,
            width: 300,
            opens: "bluetooth",
            left: <BatteryWarning size={15} className="text-bad" />,
            center: <span className="truncate text-[11.5px] font-medium text-ink-2">{d.name}</span>,
            right: <span className="tabular text-[12px] font-semibold text-bad">{d.battery}%</span>,
          });
        }, (d, connected) => {
          play(connected ? "pop" : "tick");
          showActivity({
            id: `bt-${d.name}`,
            priority: 83,
            ttl: 3500,
            width: 290,
            opens: "bluetooth",
            left: <BatteryRing level={connected ? d.battery : null} off={!connected} />,
            center: (
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="truncate text-[11.5px] font-semibold text-ink">{d.name}</span>
                <span className="text-[10.5px] text-ink-3">{connected ? "Connected" : "Disconnected"}</span>
              </span>
            ),
            right: connected && d.battery !== null ? <span className="tabular text-[12px] font-semibold text-ink">{d.battery}%</span> : undefined,
          });
        }),
        startCalendarLoop(
          (_, ev) => {
            play("chime");
            petReact("curious", 2400, ev.title);
          },
          // A task's reminder: the same chime, and the pet says what it is.
          (t) => {
            play("chime");
            petReact("curious", 2400, t.title);
          },
        ),
      ];
      setReady(true);
      if (!useSettings.getState().onboarded) {
        setTimeout(() => {
          useIsland.getState().expand("home", null, true);
          react("excited", 3500, `Hi! I'm ${usePet.getState().name}`);
          useSettings.getState().set({ onboarded: true });
          // Launch at startup is on by default: set once, on the first run only, so turning it off in
          // Settings later is respected (and updates keep working: the app is running to find them).
          if (isTauri) void import("@tauri-apps/plugin-autostart").then((m) => m.enable()).catch(() => {});
          toast("Ctrl+Alt+Space opens me anywhere", { label: "Take the tour", run: () => void import("./tour/engine").then((m) => m.startLevel("meet")) });
        }, 900);
      }
    });
    return () => {
      cancelled = true;
      cleanup.forEach((f) => f());
    };
  }, []);

  if (!ready) return null;
  return (
    <>
      <Island />
      <PlayerHost />
      <Tooltips />
    </>
  );
}

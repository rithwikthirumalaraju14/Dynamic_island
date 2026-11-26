import { AnimatePresence, motion } from "motion/react";
import { SubTabs, SUB_TABS_H } from "../ui/SubTabs";
import { DEFAULT_LINE_KEYS, LINE_KEY_LABELS, prettyKey, type LineKey } from "../state/shortcuts";
import { ChevronLeft, Keyboard, Minus, Settings, X } from "lucide-react";
import { PanelFace } from "./PanelFace";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cx } from "../lib/util";
import { MODULES } from "../modules/registry";
import { SettingsView } from "../modules/settings";
import { useIsland } from "../state/island";
import { useSettings } from "../state/settings";
import { usePrompter } from "../state/teleprompter";
import { PrompterStrip } from "../modules/teleprompter/Prompter";
import { useToasts } from "../state/toast";
import { IconButton, spring } from "../ui/primitives";
import { GROUPS, groupOf } from "../modules/groups";
import { useLive } from "../state/live";
import { useAgents } from "../state/agents";
import { useAlerts } from "../state/alerts";
import { WorkspaceSwitcher } from "../ui/workspaces";
import { TourOverlay } from "../tour/TourOverlay";
import { Onboarding } from "../onboarding/Onboarding";
import { UpdateGate } from "../ui/UpdateGate";
import { UPDATE_BAR_H, UpdateBar, UpdateSheet, useUpdateBar } from "../ui/UpdateSheet";
import { FileViewerLayer } from "../ui/FileViewer";

export const HEADER_H = 50;
export const PAD = 20;

/** Modules that are switched on. */
export function useEnabledModules() {
  const { moduleOrder, disabledModules, petEnabled } = useSettings();
  return moduleOrder.filter((id) => MODULES[id] && !disabledModules.includes(id) && (petEnabled || id !== "pet"));
}

/** Music shows while something plays, and for a few minutes after it stops. */
const MUSIC_LINGER_MS = 3 * 60_000;
function useMusicTab() {
  const playing = useLive((s) => !!s.media?.playing);
  const hasMedia = useLive((s) => !!s.media);
  const [recent, setRecent] = useState(playing);
  useEffect(() => {
    if (playing) return setRecent(true);
    if (!hasMedia) return setRecent(false);
    const t = setTimeout(() => setRecent(false), MUSIC_LINGER_MS);
    return () => clearTimeout(t);
  }, [playing, hasMedia]);
  return playing || (hasMedia && recent);
}

/** The tabs to show, in your order. A tab is hidden when all its modules are switched off. */
export function useEnabledTabs() {
  const { tabOrder, disabledModules, petEnabled } = useSettings();
  const music = useMusicTab();
  const onMusic = useIsland((s) => s.mode === "expanded" && groupOf(s.active).id === "music");
  return tabOrder.filter((id) => {
    const g = GROUPS[id];
    if (!g || !g.modules.some((m) => MODULES[m] && !disabledModules.includes(m))) return false;
    if (id === "pet" && !petEnabled) return false;
    return !g.contextual || music || onMusic;
  });
}

/** Modules of a tab that are switched on, for its switcher. */
function useTabModules(tabId: string) {
  const off = useSettings((s) => s.disabledModules);
  return (GROUPS[tabId]?.modules ?? []).filter((m) => MODULES[m] && !off.includes(m));
}

/** Little counts on tabs: things that need you. */
function useBadges(): Record<string, { n: number; tone: "warn" | "accent" } | undefined> {
  const waiting = useAgents((s) => Object.keys(s.asks).length + Object.values(s.sessions).filter((x) => x.state === "waiting").length);
  const unread = useAlerts((s) => s.alerts.filter((a) => !a.read && a.source !== "agent").length);
  return {
    agents: waiting ? { n: waiting, tone: "warn" } : undefined,
    alerts: unread ? { n: unread, tone: "accent" } : undefined,
    activity: waiting ? { n: waiting, tone: "warn" } : unread ? { n: unread, tone: "accent" } : undefined,
  };
}

function Badge({ b }: { b?: { n: number; tone: "warn" | "accent" } }) {
  return (
    <AnimatePresence>
      {b && (
        <motion.span
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          exit={{ scale: 0 }}
          transition={spring}
          className={cx("absolute -top-1.5 -left-2 grid h-[14px] min-w-[14px] place-items-center rounded-full px-[3px] text-[8.5px] font-bold text-black ring-2 ring-island", b.tone === "warn" ? "bg-warn" : "bg-[#ff5a5f] text-white")}
        >
          {b.n > 9 ? "9+" : b.n}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function TabBar() {
  const { active, settingsOpen, helpOpen, setActive, set } = useIsland();
  const tabs = useEnabledTabs();
  const current = groupOf(active).id;
  const badges = useBadges();
  // When every name doesn't fit (say Now playing joins in), inactive tabs show just their icon.
  const row = useRef<HTMLDivElement>(null);
  const natural = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const check = () => row.current && natural.current && setCompact(natural.current.scrollWidth > row.current.clientWidth);
    check();
    const ro = new ResizeObserver(check);
    if (row.current) ro.observe(row.current);
    return () => ro.disconnect();
  }, [tabs.join()]);
  return (
    <div data-tour="tabbar" className="flex items-center gap-1 px-4 pt-1" style={{ height: HEADER_H }}>
      <WorkspaceSwitcher compact />
      <div className="mx-1 h-4 w-px shrink-0 bg-white/10" />
      {/* compact: icons spread evenly across the bar instead of bunching on the left */}
      <div ref={row} className={cx("relative flex min-w-0 flex-1 items-center gap-0.5", compact && "justify-evenly")}>
        {/* every tab with its name, invisible: how wide the row would be */}
        <div ref={natural} aria-hidden className="pointer-events-none invisible absolute top-0 left-0 flex gap-0.5">
          {tabs.map((id) => {
            const Icon = GROUPS[id].icon;
            return (
              <span key={id} className="flex h-8 shrink-0 items-center gap-1 px-2 text-[11px] font-medium">
                <Icon size={14} />
                <span className="whitespace-nowrap">{GROUPS[id].title}</span>
              </span>
            );
          })}
        </div>
        {tabs.map((id, i) => {
          const g = GROUPS[id];
          const on = !settingsOpen && current === id;
          const Icon = g.icon;
          return (
            <motion.button
              key={id}
              data-active={on ? "true" : undefined}
              data-tab={id}
              onClick={() => setActive(id, null, true)}
              whileTap={{ scale: 0.94 }}
              title={`${g.title} (${i + 1})`}
              className={cx("focus-ring relative flex h-8 shrink-0 items-center rounded-full px-2 text-[11px] font-medium outline-none transition-colors", on ? "text-ink" : "text-ink-3 hover:text-ink-2")}
            >
              {on && <motion.span layoutId="tab-pill" transition={spring} className="absolute inset-0 rounded-full bg-white/11 ring-1 ring-white/8" />}
              <motion.span className="relative" animate={on ? { rotate: [0, -10, 8, 0], scale: [1, 1.12, 1] } : {}} transition={{ duration: 0.4 }}>
                <Icon size={14} />
                <Badge b={badges[id]} />
              </motion.span>
              <AnimatePresence initial={false}>
                {(!compact || on) && (
                  <motion.span
                    key="label"
                    initial={{ width: 0, opacity: 0 }}
                    animate={{ width: "auto", opacity: 1 }}
                    exit={{ width: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: [0.25, 1, 0.5, 1] }}
                    className="relative overflow-hidden pl-1 whitespace-nowrap"
                  >
                    {g.title}
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          );
        })}
      </div>
      <div className="-mr-1 flex shrink-0 items-center">
      <PanelFace />
      {/* Every shortcut on one sheet (also with ?). */}
      <IconButton label="Shortcuts (?)" size="sm" active={helpOpen} onClick={() => set({ helpOpen: !helpOpen })}>
        <Keyboard size={15} />
      </IconButton>
      <IconButton label="Settings (Ctrl+,)" size="sm" active={settingsOpen} onClick={() => set({ settingsOpen: !settingsOpen })}>
        <motion.span animate={{ rotate: settingsOpen ? 90 : 0 }} transition={spring}>
          <Settings size={15} />
        </motion.span>
      </IconButton>
      {/* With expand-on-hover the pill opens before its own minimize button can be reached, so it lives here too. */}
      <IconButton
        label="Minimize to a slim bar (Ctrl+Alt+M)"
        size="sm"
        onClick={() => {
          const s = useIsland.getState();
          s.collapse();
          s.set({ hoverArmed: false });
          useSettings.getState().set({ minimized: true });
        }}
      >
        <Minus size={15} />
      </IconButton>
      <IconButton label="Close (Esc)" size="sm" onClick={() => useIsland.getState().collapse()}>
        <X size={15} />
      </IconButton>
      </div>
    </div>
  );
}

function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-40 flex flex-col items-center gap-1.5">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={spring}
            className={cx(
              "pointer-events-auto flex items-center gap-3 rounded-full py-1.5 pr-1.5 pl-3.5 text-[12px] shadow-[0_10px_30px_-6px_rgba(0,0,0,0.8)] ring-1 backdrop-blur-xl",
              t.tone === "bad" ? "bg-[#2a1418]/95 text-bad ring-bad/25" : "bg-panel-3/95 text-ink ring-white/10",
            )}
          >
            {t.text}
            {t.action ? (
              <button
                onClick={() => {
                  t.action!.run();
                  dismiss(t.id);
                }}
                className="rounded-full bg-ink px-2.5 py-0.5 text-[11.5px] font-semibold text-black"
              >
                {t.action.label}
              </button>
            ) : (
              <span className="w-1" />
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

const KEYS: [string, string][] = [
  ["← →", "Previous / next tab"],
  ["1 – 9", "Jump to a tab"],
  ["Home  End", "First / last tab"],
  ["/", "Search or type in this tab"],
  ["Tab", "Move between buttons"],
  ["Ctrl+,", "Settings"],
  ["Alt+1…9", "Switch folder"],
  ["Esc", "Close, back to your app"],
  ["Ctrl+Alt+Space", "Open from anywhere"],
  ["Ctrl+Alt+T", "Quick task"],
  ["Ctrl+Alt+R", "Teleprompter start / pause"],
  ["Ctrl+Alt+P", "Play / pause music"],
  ["Ctrl+Alt+N", "Next song"],
  ["Ctrl+Alt+Shift+N", "Previous song"],
  ["Ctrl+Alt+Shift+H", "Like the song playing"],
  ["Ctrl+Alt+D", "Open Discover"],
  ["Space", "Discover: play / pause"],
  ["Shift+← →", "Discover: previous / next song"],
  ["L  ·  Y", "Discover: like · lyrics"],
  ["Ctrl+Alt+B", "Pet roams / goes home"],
  ["Ctrl+Alt+M", "Minimize"],
];

/** Press ? for this. */
function ShortcutHelp() {
  const open = useIsland((s) => s.helpOpen);
  // The lines' shortcuts are yours to change, so they're read from Settings.
  const lk = { ...DEFAULT_LINE_KEYS, ...(useSettings((st) => st.lineKeys) ?? {}) };
  const lineRows: [string, string][] = (Object.keys(LINE_KEY_LABELS) as LineKey[]).filter((k) => lk[k]).map((k) => [prettyKey(lk[k]), LINE_KEY_LABELS[k]]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => useIsland.getState().set({ helpOpen: false })}
          className="absolute inset-0 z-30 grid place-items-center bg-island/80 backdrop-blur-[2px]"
        >
          <motion.div initial={{ y: 6 }} animate={{ y: 0 }} transition={spring} className="w-[560px] rounded-2xl bg-[#121217] p-3.5 ring-1 ring-white/10">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[12.5px] font-semibold">Keyboard shortcuts</span>
              <span className="flex items-center gap-2">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    useIsland.getState().set({ helpOpen: false });
                    useIsland.getState().setActive("learn");
                  }}
                  className="rounded-full bg-ink px-2.5 py-0.5 text-[10.5px] font-semibold text-black hover:bg-white"
                >
                  Open the tutorial
                </button>
                <span className="text-[10.5px] text-ink-4">? or Esc to close</span>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-5 gap-y-1">
              {[...KEYS, ...lineRows].map(([k, label]) => (
                <div key={k} className="flex items-center justify-between gap-3 text-[11px]">
                  <span className="truncate text-ink-2">{label}</span>
                  <kbd className="shrink-0 rounded-md bg-white/8 px-1.5 py-[1px] font-mono text-[10px] text-ink ring-1 ring-white/10">{k}</kbd>
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The switcher at the top of a tab with several modules (Plan: To-do · Calendar). */
// Tall enough that the switch never crowds the first row of the view below it.
const SUB_H = SUB_TABS_H;
function SubSwitch({ tabId }: { tabId: string }) {
  const active = useIsland((s) => s.active);
  const mods = useTabModules(tabId);
  const badges = useBadges();
  return (
    <div className="px-5">
      <SubTabs
        layoutId={`sub-pill-${tabId}`}
        value={active}
        onChange={(m) => useIsland.getState().setActive(m)}
        tabs={mods.map((m) => ({ id: m, label: MODULES[m].title, icon: MODULES[m].icon, badge: <Badge b={badges[m]} /> }))}
      />
    </div>
  );
}

/** Modules opened from elsewhere (System from Home, Learn from Help) get a way back. */
function BackBar({ tabId }: { tabId: string }) {
  const active = useIsland((s) => s.active);
  const g = GROUPS[tabId];
  return (
    <div className="flex items-center gap-1.5 px-4" style={{ height: SUB_H }}>
      <button onClick={() => useIsland.getState().setActive(g.modules[0])} className="flex h-7 items-center gap-1 rounded-full pr-2.5 pl-1.5 text-[11.5px] font-medium text-ink-3 hover:bg-white/8 hover:text-ink">
        <ChevronLeft size={14} /> {g.title}
      </button>
      <span className="text-[11.5px] text-ink-4">/</span>
      <span className="text-[11.5px] font-semibold">{MODULES[active]?.title}</span>
    </div>
  );
}

/** Every module in tab order, for slide direction. */
const FLAT = Object.values(GROUPS).flatMap((g) => [...g.modules, ...(g.hidden ?? [])]);

export function ExpandedContent({ width, height }: { width: number; height: number }) {
  const { active, settingsOpen } = useIsland();
  const tab = groupOf(active);
  const tabMods = useTabModules(tab.id);
  const prev = useRef(active);
  const dir = FLAT.indexOf(active) >= FLAT.indexOf(prev.current) ? 1 : -1;
  prev.current = active;
  const bar = settingsOpen ? null : tab.hidden?.includes(active) ? "back" : tabMods.length > 1 ? "switch" : null;
  const key = settingsOpen ? "settings" : active;
  const View = settingsOpen ? SettingsView : (MODULES[active] ?? MODULES.home).View;
  const prompting = usePrompter((p) => p.phase !== "idle");
  const updateBar = useUpdateBar();

  // While reading, the whole island is the teleprompter strip (no tabs).
  if (prompting)
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} className="absolute top-0 left-1/2 -translate-x-1/2 pt-3" style={{ width, height }}>
        <PrompterStrip />
      </motion.div>
    );

  return (
    <div className="absolute top-0 left-1/2 -translate-x-1/2" style={{ width, height }}>
      <ShortcutHelp />
      <TourOverlay width={width} height={height} />
      <Onboarding />
      <UpdateGate />
      <UpdateSheet />
      <TabBar />
      {bar === "switch" && <SubSwitch tabId={tab.id} />}
      {bar === "back" && <BackBar tabId={tab.id} />}
      <div data-island-content className="relative" style={{ height: height - HEADER_H - (bar ? SUB_H : 0) - (updateBar ? UPDATE_BAR_H : 0) }}>
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={key}
            custom={dir}
            variants={{
              enter: (d: number) => ({ opacity: 0, x: 10 * d }),
              center: { opacity: 1, x: 0, transition: { duration: 0.22, ease: [0.25, 1, 0.5, 1] } },
              exit: (d: number) => ({ opacity: 0, x: -8 * d, transition: { duration: 0.12, ease: [0.4, 0, 1, 1] } }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            className="absolute inset-0 will-change-[transform,opacity]"
            style={{ padding: `3px ${PAD}px ${PAD}px` }}
          >
            <View />
          </motion.div>
        </AnimatePresence>
        <FileViewerLayer />
        <Toaster />
      </div>
      <UpdateBar />
    </div>
  );
}

import { getVersion } from "@tauri-apps/api/app";
import { comboOf, DEFAULT_LINE_KEYS, LINE_KEY_LABELS, prettyKey, useLineKeyErrors, type LineKey } from "../../state/shortcuts";
import { ALL_QUICK, DEFAULT_QUICK, QUICK, type QuickId } from "../../island/QuickBar";
import { useColors } from "../../state/colors";
import { usePhone } from "../../state/phone";
import { setKeepAwake } from "../../state/awake";
import { HOME_NAME } from "../../pet/PetHome";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { AnimatePresence, motion, Reorder } from "motion/react";
import { ArrowDown, ArrowUp, Bell, Cable, Search, Check, Coffee, Eye, FolderKanban, Hammer, Heart, GripVertical, Info, Keyboard, LayoutGrid, Monitor, Music2, Palette, PawPrint, Pencil, RotateCcw, Settings2, Shield, Trash2, X, Zap } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { LicenseRow, UpdateRow } from "./UpdateAndLicense";
import { openWhatsNew } from "../../state/updates";
import { api, isTauri, type BetaInfo, type MonitorInfo } from "../../lib/bridge";
import { Logo } from "../../ui/Logo";
import { cx, plural } from "../../lib/util";
import { ACCENTS, DEFAULT_SETTINGS, resetAllSettings, resetSettings, useSettings, type AccentName } from "../../state/settings";
import { FAN_ACTIONS, kb, useWorkshop, type ActionId } from "../../state/workshop";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useIsland } from "../../state/island";
import { useStash } from "../../state/stash";
import { deleteWorkspace, workspaceStats } from "../../state/workspaceOps";
import { DEFAULT_WS, useWorkspaces } from "../../state/workspaces";
import { WorkspaceDot, WorkspaceForm } from "../../ui/workspaces";
import { toast } from "../../state/toast";
import { Button, IconButton, Kbd, Segmented, Slider, Toggle, bouncy, spring } from "../../ui/primitives";
import { PetCustomizer } from "../pet";
import { usePet } from "../../state/pet";
import { callPetHome } from "../../state/buddy";
import { MODULES } from "../registry";
import { GROUPS } from "../groups";
import { AgentConnectionsSummary } from "../agents";
import { useAlerts } from "../../state/alerts";

/** What's typed in Settings' search box: rows that don't match it hide themselves. */
const SearchQuery = createContext("");
const matches = (q: string, ...texts: (string | undefined)[]) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = texts.filter(Boolean).join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
};

/** A small heading that splits a long section into groups (hidden while searching). */
function Heading({ children }: { children: ReactNode }) {
  if (useContext(SearchQuery)) return null;
  return <div className="pt-4 pb-1.5 text-[10.5px] font-semibold tracking-wide text-ink-4 uppercase first:pt-1">{children}</div>;
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const q = useContext(SearchQuery);
  if (q && !matches(q, label, hint)) return null;
  return (
    <div data-row className="flex items-center justify-between gap-4 py-2">
      <div className="min-w-0">
        <div className="text-[12.5px] text-ink">{label}</div>
        {hint && <div className="text-[11px] leading-snug text-ink-3">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** The round buttons under the closed notch: on or off, which ones, in what order. */
function QuickBarSettings() {
  const s = useSettings();
  return (
    <div className="divide-y divide-white/6">
      <Heading>Quick bar</Heading>
      <Row label="Quick bar under the notch" hint="Rest the cursor on the closed notch: round buttons slide out for one-click screenshots, clipboard, colour picker, phone, keep awake and a focus timer.">
        <Toggle checked={s.quickBarOn} onChange={(v) => s.set({ quickBarOn: v })} />
      </Row>
      {s.quickBarOn && (
        <>
          <Heading>Buttons</Heading>
          <QuickOnlyWhenRelevant />
        </>
      )}
    </div>
  );
}

function General() {
  const s = useSettings();
  const [auto, setAuto] = useState(false);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  useEffect(() => {
    if (!isTauri) return;
    void isEnabled().then(setAuto).catch(() => {});
    void api.listMonitors().then(setMonitors);
  }, []);
  return (
    <div className="divide-y divide-white/6">
      <Heading>Starting up</Heading>
      <Row label="Launch at startup" hint="Start My Island when you sign in to Windows.">
        <Toggle
          checked={auto}
          onChange={async (v) => {
            try {
              await (v ? enable() : disable());
              setAuto(v);
            } catch {
              toast("Couldn't change startup setting", undefined, "bad");
            }
          }}
        />
      </Row>
      <Row label="Stop My Island" hint="Closes it completely until you open it again from the Start menu. To keep it from starting with Windows, turn off Launch at startup.">
        <Button size="sm" onClick={() => void api.quitApp()}>
          Quit
        </Button>
      </Row>
      <Heading>Opening and closing</Heading>
      <Row label="Expand on hover" hint="Open the island just by resting the cursor on it.">
        <Toggle checked={s.expandOnHover} onChange={(v) => s.set({ expandOnHover: v })} />
      </Row>
      <Row label="Auto-collapse delay" hint="How long the island stays open after the cursor leaves.">
        <Segmented
          id="collapse"
          value={String(s.collapseDelay)}
          onChange={(v) => s.set({ collapseDelay: +v })}
          options={[
            { value: "250", label: "Fast" },
            { value: "450", label: "Normal" },
            { value: "1200", label: "Relaxed" },
          ]}
        />
      </Row>
      <Row label="Hide during fullscreen" hint="Get out of the way for games, videos and presentations.">
        <Toggle checked={s.autohideFullscreen} onChange={(v) => s.set({ autohideFullscreen: v })} />
      </Row>
      <Heading>Screen and sound</Heading>
      <Row label="Display" hint="Which monitor the island lives on.">
        <select
          value={s.monitor}
          onChange={(e) => s.set({ monitor: +e.target.value })}
          className="h-7 max-w-[180px] rounded-full bg-white/8 px-2.5 text-[12px] text-ink-2 outline-none"
        >
          <option value={-1} className="bg-panel-2">Primary display</option>
          {monitors.map((m) => (
            <option key={m.index} value={m.index} className="bg-panel-2">
              {m.name.replace(/^\\\\\.\\/, "")} · {m.width}×{m.height}{m.primary ? " (primary)" : ""}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Sounds" hint="Soft chimes for timers, completed tasks and your pet.">
        <Toggle checked={s.sounds} onChange={(v) => s.set({ sounds: v })} />
      </Row>
      <Row label="Show volume & brightness changes" hint="Change them with your keys or Windows' sliders and the island shows the level for a moment. Ctrl+scroll on the island changes brightness.">
        <Toggle checked={s.volumeHud} onChange={(v) => s.set({ volumeHud: v })} />
      </Row>
      <Heading>Updates and motion</Heading>
      <Row label="Download updates automatically" hint="New versions download quietly in the background; you choose when to restart. About has the button to check now.">
        <Toggle checked={s.autoUpdate} onChange={(v) => s.set({ autoUpdate: v })} />
      </Row>
      <Row label="Reduce motion" hint="Tone down animations across the island.">
        <Toggle checked={s.reduceMotion} onChange={(v) => s.set({ reduceMotion: v })} />
      </Row>
    </div>
  );
}

function Appearance() {
  const s = useSettings();
  return (
    <div className="divide-y divide-white/6">
      <Heading>Where and shape</Heading>
      <Row label="Where" hint="At the top like a notch, or as a side deck on the left or right edge (like a phone's edge panel).">
        <Segmented
          id="placement"
          value={s.placement ?? "top"}
          onChange={(v) => s.set({ placement: v })}
          options={[
            { value: "top", label: "Top" },
            { value: "left", label: "Left edge" },
            { value: "right", label: "Right edge" },
          ]}
        />
      </Row>
      <Row label="Island shape" hint="Notch hugs the top edge; pill floats just below it.">
        <Segmented
          id="shape"
          value={s.islandStyle}
          onChange={(v) => s.set({ islandStyle: v })}
          options={[
            { value: "notch", label: "Notch" },
            { value: "pill", label: "Pill" },
          ]}
        />
      </Row>
      <Heading>The eyes</Heading>
      <Row label="Living notch" hint="Two eyes in the middle of the closed island. They follow your cursor, blink, smile when you hover, bob to music and doze off when you step away.">
        <Toggle checked={s.livingNotch} onChange={(v) => s.set({ livingNotch: v })} />
      </Row>
      {s.livingNotch && (
        <>
          <Row label="Eyes follow your cursor" hint="Off: they look straight ahead and glance around now and then.">
            <Toggle checked={s.livingNotchFollow} onChange={(v) => s.set({ livingNotchFollow: v })} />
          </Row>
          <Row label="Eye colour">
            <Segmented
              id="eyes-colour"
              value={s.livingNotchColor}
              onChange={(v) => s.set({ livingNotchColor: v })}
              options={[
                { value: "white", label: "White" },
                { value: "accent", label: "Accent" },
              ]}
            />
          </Row>
        </>
      )}
      <Heading>Size and motion</Heading>
      <Row label="Animation speed" hint="How every open, close and morph feels. Reduce motion (in General) turns them off.">
        <Segmented
          id="motion-speed"
          value={s.motionSpeed ?? "smooth"}
          onChange={(v) => s.set({ motionSpeed: v })}
          options={[
            { value: "snappy", label: "Snappy" },
            { value: "smooth", label: "Smooth" },
            { value: "relaxed", label: "Relaxed" },
          ]}
        />
      </Row>
      <Row label="Notch size" hint="How big the closed notch is.">
        <Segmented
          id="notch-size"
          value={s.notchSize ?? "medium"}
          onChange={(v) => s.set({ notchSize: v })}
          options={[
            { value: "small", label: "Small" },
            { value: "medium", label: "Medium" },
            { value: "large", label: "Large" },
          ]}
        />
      </Row>
      <Row label="Minimized" hint="Shrink to a slim bar (or use the ⌃ button on the pill). Rest the cursor on the bar to bring it back.">
        <Toggle checked={s.minimized} onChange={(v) => s.set({ minimized: v })} />
      </Row>
      <Row label="Minimized bar size" hint="How thick and long the slim bar is while minimized.">
        <Segmented
          id="slim-size"
          value={s.slimSize ?? "medium"}
          onChange={(v) => s.set({ slimSize: v })}
          options={[
            { value: "thin", label: "Thin" },
            { value: "medium", label: "Medium" },
            { value: "thick", label: "Thick" },
          ]}
        />
      </Row>
      <Row label="Open island size" hint="Auto fits your screen, so a small or high-scale laptop isn't covered. Pick a size to override it.">
        <Segmented
          id="panel-size"
          value={s.panelSize ?? "auto"}
          onChange={(v) => s.set({ panelSize: v })}
          options={[
            { value: "auto", label: "Auto" },
            { value: "small", label: "Small" },
            { value: "medium", label: "Medium" },
            { value: "large", label: "Large" },
          ]}
        />
      </Row>
      <Heading>Colour</Heading>
      <Row label="Accent color">
        <div className="flex gap-1.5">
          {(Object.keys(ACCENTS) as AccentName[]).map((a) => (
            <motion.button
              key={a}
              whileHover={{ scale: 1.15 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => s.set({ accent: a })}
              title={a}
              className={cx("h-6 w-6 rounded-full ring-2 ring-offset-2 ring-offset-panel transition", s.accent === a ? "ring-white" : "ring-transparent")}
              style={{ background: ACCENTS[a] }}
            />
          ))}
        </div>
      </Row>
      <Row label="Match album art" hint="Tint the island with the colors of what's playing.">
        <Toggle checked={s.useArtworkAccent} onChange={(v) => s.set({ useArtworkAccent: v })} />
      </Row>
      <Row label="Island transparency" hint="Make the closed pill and the open island see-through for a glass look. 100% is solid.">
        <div className="w-[200px] space-y-1.5">
          {(
            [
              // The open island holds text, so it stays readable: no lower than 60%.
              ["Closed", "pillOpacity", 0.4],
              ["Open", "panelOpacity", 0.6],
            ] as const
          ).map(([label, key, min]) => (
            <div key={key} className="flex items-center gap-2">
              <span className="w-11 text-[11px] text-ink-3">{label}</span>
              <Slider className="flex-1" min={min} max={1} value={Math.max(min, (s[key] ?? 100) / 100)} onChange={(v) => s.set({ [key]: Math.round(v * 100) })} label={`${label} transparency`} />
              <span className="tabular w-8 text-right text-[11px] text-ink-3">{Math.max(min * 100, s[key] ?? 100)}%</span>
            </div>
          ))}
        </div>
      </Row>
      <Row label="Glow strength" hint="How deep the colour glow is around the island and behind album art. Drag to the left for none.">
        <div className="flex w-[160px] items-center gap-2">
          <Slider className="flex-1" value={(s.glowStrength ?? 55) / 100} onChange={(v) => s.set({ glowStrength: Math.round(v * 100) })} label="Glow strength" />
          <span className="tabular w-7 text-right text-[11px] text-ink-3">{s.glowStrength ?? 55}</span>
        </div>
      </Row>
      <Row label="Glow moves with the music" hint="While something plays, the glow under the notch swells on the beat and settles in between. Drag to the left for a steady glow.">
        <div className="flex w-[160px] items-center gap-2">
          <Slider className="flex-1" value={(s.glowBeat ?? 60) / 100} onChange={(v) => s.set({ glowBeat: Math.round(v * 100) })} label="How much the glow moves with the music" />
          <span className="tabular w-9 text-right text-[11px] text-ink-3">{(s.glowBeat ?? 60) === 0 ? "Off" : s.glowBeat ?? 60}</span>
        </div>
      </Row>
      <Row label="Eyes and pet dance to the beat" hint="The eyes on the notch, the face in the header and your pet bob along with what's playing, all in step.">
        <Toggle checked={s.beatFace !== false} onChange={(v) => s.set({ beatFace: v })} />
      </Row>
      <Heading>On the closed notch</Heading>
      <Row label="Clock in collapsed island">
        <Toggle checked={s.showClock} onChange={(v) => s.set({ showClock: v })} />
      </Row>
      {s.petEnabled && (
        <Row label="Pet in collapsed island">
          <Toggle checked={s.showPetInPill} onChange={(v) => s.set({ showPetInPill: v })} />
        </Row>
      )}
    </div>
  );
}

/** Master switch for the pet, then its customizer when it's on. */
function PetSettings() {
  const petEnabled = useSettings((s) => s.petEnabled);
  const keepAgentPets = useSettings((s) => s.agentPetsWithoutMochi);
  const name = usePet((p) => p.name);
  const kind = usePet((p) => p.kind);
  const petHome = useSettings((s) => s.petHome);
  return (
    <div className="space-y-2">
      <Row label={`Show ${name}`} hint="Turn the pet off everywhere: the notch, Home, the desktop and reminders. Coding agents then show as simple badges.">
        <Toggle
          checked={petEnabled}
          onChange={(v) => {
            if (!v && usePet.getState().out) callPetHome();
            useSettings.getState().set({ petEnabled: v });
          }}
        />
      </Row>
      {petEnabled && (
        <Row label={`${name}'s ${HOME_NAME[kind]}`} hint="Its home, on Home and in the Pet room. Click it to send it for a nap.">
          <Toggle checked={petHome} onChange={(v) => useSettings.getState().set({ petHome: v })} />
        </Row>
      )}
      {petEnabled ? (
        <PetCustomizer />
      ) : (
        <Row label="Keep pets for coding agents" hint="Show each agent as its own little animal even with the pet off.">
          <Toggle checked={keepAgentPets} onChange={(v) => useSettings.getState().set({ agentPetsWithoutMochi: v })} />
        </Row>
      )}
    </div>
  );
}

function Modules() {
  const { tabOrder, disabledModules, set } = useSettings();
  const toggle = (m: string, on: boolean) => set({ disabledModules: on ? disabledModules.filter((d) => d !== m) : [...disabledModules, m] });
  return (
    <div>
      <div className="mb-2 text-[11.5px] text-ink-3">Drag to reorder tabs. Switch off the parts you don't use; their data is kept and they come back when you switch them on.</div>
      <Reorder.Group axis="y" values={tabOrder} onReorder={(v) => set({ tabOrder: v })} className="space-y-1.5">
        {tabOrder.map((id) => {
          const g = GROUPS[id];
          if (!g) return null;
          const parts = [...g.modules, ...(g.hidden ?? [])].filter((m) => MODULES[m] && m !== "home");
          const anyOn = id === "home" || g.modules.some((m) => !disabledModules.includes(m));
          const Icon = g.icon;
          return (
            <Reorder.Item key={id} value={id} className="cursor-grab rounded-2xl bg-white/5 px-3 py-2 active:cursor-grabbing" whileDrag={{ scale: 1.02, boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }}>
              <div className="flex items-center gap-3">
                <GripVertical size={14} className="text-ink-4" />
                <Icon size={15} className={anyOn ? "text-[var(--accent-ink)]" : "text-ink-4"} />
                <div className="min-w-0 flex-1">
                  <div className={cx("text-[12.5px] font-medium", !anyOn && "text-ink-3")}>{g.title}</div>
                  <div className="truncate text-[10.5px] text-ink-3">
                    {g.contextual ? "Appears while something is playing" : id === "home" ? "Your dashboard; System and Learn open from here" : parts.length > 1 ? "Switch between them at the top of the tab" : MODULES[parts[0]]?.description}
                  </div>
                </div>
                {parts.length === 1 && <Toggle checked={!disabledModules.includes(parts[0])} onChange={(v) => toggle(parts[0], v)} label={g.title} />}
              </div>
              {parts.length > 1 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5 pl-[50px]" onPointerDown={(e) => e.stopPropagation()}>
                  {parts.map((m) => {
                    const M = MODULES[m];
                    const on = !disabledModules.includes(m);
                    const MI = M.icon;
                    return (
                      <motion.button
                        key={m}
                        whileTap={{ scale: 0.94 }}
                        role="switch"
                        aria-checked={on}
                        onClick={() => toggle(m, !on)}
                        title={M.description}
                        className={cx("flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium ring-1 transition-colors", on ? "bg-[var(--accent)]/14 text-ink ring-[var(--accent)]/40" : "bg-white/[0.04] text-ink-4 ring-white/[0.06] hover:text-ink-2")}
                      >
                        <MI size={12} /> {M.title}
                        {on && <Check size={11} strokeWidth={3} className="text-[var(--accent-ink)]" />}
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </Reorder.Item>
          );
        })}
      </Reorder.Group>
    </div>
  );
}

function Workspaces() {
  const { workspaces, update, create, reorder, current } = useWorkspaces();
  const [editing, setEditing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-2">
      <div className="text-[11.5px] leading-relaxed text-ink-3">
        Folders keep a project's docs, files, links, subfolders, task lists and tasks together. Clipboard history stays shared until you file a clip.
      </div>
      <Reorder.Group axis="y" values={workspaces.map((w) => w.id)} onReorder={reorder} className="space-y-1.5">
        {workspaces.map((w) => {
          const st = workspaceStats(w.id);
          return (
            <Reorder.Item key={w.id} value={w.id} className="rounded-2xl bg-white/5 ring-1 ring-white/5" whileDrag={{ scale: 1.02, boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }}>
              <AnimatePresence mode="wait" initial={false}>
                {editing === w.id ? (
                  <motion.div key="edit" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                    <WorkspaceForm
                      initial={w}
                      submitLabel="Save"
                      onCancel={() => setEditing(null)}
                      onSubmit={(patch) => {
                        update(w.id, patch);
                        setEditing(null);
                        toast("Folder updated");
                      }}
                    />
                  </motion.div>
                ) : confirm === w.id ? (
                  <motion.div key="confirm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-2 p-3">
                    <div className="text-[12.5px]">
                      Delete <b>{w.name}</b>? It holds {plural(st.items, "saved item")} and {plural(st.openTodos, "open task")}.
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" onClick={() => setConfirm(null)}>Cancel</Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          const undo = deleteWorkspace(w.id, "move");
                          setConfirm(null);
                          toast(`Deleted ${w.name} — content moved to Personal`, { label: "Undo", run: undo });
                        }}
                      >
                        Move content to Personal
                      </Button>
                      <Button
                        size="sm"
                        tone="danger"
                        onClick={() => {
                          const undo = deleteWorkspace(w.id, "delete");
                          setConfirm(null);
                          toast(`Deleted ${w.name} and its content`, { label: "Undo", run: undo }, "bad");
                        }}
                      >
                        Delete everything
                      </Button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div key="row" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="group flex cursor-grab items-center gap-3 px-3 py-2 active:cursor-grabbing">
                    <GripVertical size={13} className="shrink-0 text-ink-4" />
                    <WorkspaceDot ws={w} size={30} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                        {w.name}
                        {current === w.id && <span className="rounded-full bg-white/10 px-1.5 text-[9.5px] font-medium text-ink-2">current</span>}
                      </div>
                      <div className="truncate text-[10.5px] text-ink-3">
                        {plural(st.docs, "doc")} · {plural(st.files, "file")} · {plural(st.links, "link")} · {plural(st.openTodos, "open task")}
                      </div>
                    </div>
                    <div className="flex opacity-0 transition-opacity group-hover:opacity-100">
                      <IconButton label="Edit" size="sm" onClick={() => setEditing(w.id)}>
                        <Pencil size={13} />
                      </IconButton>
                      {w.id !== DEFAULT_WS && (
                        <IconButton label="Delete" size="sm" tone="danger" onClick={() => setConfirm(w.id)}>
                          <Trash2 size={13} />
                        </IconButton>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </Reorder.Item>
          );
        })}
      </Reorder.Group>
      <AnimatePresence initial={false} mode="wait">
        {adding ? (
          <motion.div key="form" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-2xl bg-white/5 ring-1 ring-white/8">
            <WorkspaceForm
              submitLabel="Create"
              onCancel={() => setAdding(false)}
              onSubmit={(w) => {
                create(w.name, w.icon, w.color, w.description);
                setAdding(false);
                toast(`Created ${w.name}`);
              }}
            />
          </motion.div>
        ) : (
          <motion.button
            key="btn"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            transition={bouncy}
            onClick={() => setAdding(true)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-white/12 py-2.5 text-[12.5px] text-ink-3 hover:border-white/25 hover:text-ink-2"
          >
            <FolderKanban size={14} /> New folder
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function Notifications() {
  const s = useSettings();
  const access = useAlerts((a) => a.access);
  const label = { allowed: "Allowed", pending: "Checking…", denied: "Blocked by Windows", unavailable: "Unavailable" }[access];
  return (
    <div className="space-y-3">
      <div className="divide-y divide-white/6">
        <Heading>On the notch</Heading>
        <Row label="Caps Lock, Num Lock & Scroll Lock" hint="A quick card on the notch when you switch one, with the key's light on or off.">
          <Toggle checked={s.lockKeysHud} onChange={(v) => s.set({ lockKeysHud: v })} />
        </Row>
        {s.lockKeysHud && (
          <Row label="Keep an “A” on the notch while Caps Lock is on" hint="So you never type a password in capitals by mistake.">
            <Toggle checked={s.capsBadge} onChange={(v) => s.set({ capsBadge: v })} />
          </Row>
        )}
        <Heading>Windows notifications</Heading>
        <Row label="Show app notifications" hint="Teams, Outlook, Slack, browsers… appear briefly in the island and in Activity → Notifications.">
          <Toggle checked={s.mirrorNotifications} onChange={(v) => s.set({ mirrorNotifications: v })} />
        </Row>
        <Heading>History</Heading>
        <Row label="Clear notification history" hint="Older notifications are removed automatically.">
          <Segmented
            id="alert-ret"
            value={s.alertRetention}
            onChange={(v) => s.set({ alertRetention: v })}
            options={[
              { value: "1h", label: "1h" },
              { value: "24h", label: "1 day" },
              { value: "7d", label: "1 week" },
              { value: "never", label: "Never" },
            ]}
          />
        </Row>
        <Row label="Clear finished agent sessions" hint="How long a finished Claude Code / agent session stays visible.">
          <Segmented
            id="session-ret"
            value={s.sessionRetention}
            onChange={(v) => s.set({ sessionRetention: v })}
            options={[
              { value: "5m", label: "5m" },
              { value: "15m", label: "15m" },
              { value: "1h", label: "1h" },
              { value: "never", label: "Never" },
            ]}
          />
        </Row>
        <Row label="Windows notification access" hint="Needed to read other apps' notifications. Nothing leaves this PC.">
          <span className="flex items-center gap-2">
            <span className={cx("text-[11.5px] font-medium", access === "allowed" ? "text-good" : "text-ink-3")}>{label}</span>
            {access === "denied" && (
              <Button size="sm" onClick={() => void api.openUrl("ms-settings:privacy-notifications")}>
                Open
              </Button>
            )}
          </span>
        </Row>
      </div>
      <AgentConnectionsSummary />
    </div>
  );
}

function Privacy() {
  const s = useSettings();
  const clearClips = useStash((x) => x.clearClips);
  return (
    <div className="divide-y divide-white/6">
      <Heading>Screen sharing</Heading>
      <Row label="Hide pet from screen sharing" hint="Invisible in Teams/Zoom shares and recordings — you still see it.">
        <Toggle checked={s.hidePetFromCapture} onChange={(v) => s.set({ hidePetFromCapture: v })} />
      </Row>
      <Row label="Hide island from screen sharing" hint="Keep the whole island out of shares and screenshots.">
        <Toggle checked={s.hideIslandFromCapture} onChange={(v) => s.set({ hideIslandFromCapture: v })} />
      </Row>
      <Heading>Clipboard</Heading>
      <Row label="Capture clipboard history" hint="Text you copy is saved locally. Password managers that flag secrets are skipped.">
        <Toggle checked={s.clipboardCapture} onChange={(v) => s.set({ clipboardCapture: v })} />
      </Row>
      {s.clipboardCapture && (
        <Row label="Save copied images" hint="Screenshots and copied pictures are kept as images in the app's data folder, and deleted when they leave the history.">
          <Toggle checked={s.clipboardImages} onChange={(v) => s.set({ clipboardImages: v })} />
        </Row>
      )}
      <Row label="History size" hint="Older unpinned clips are trimmed automatically.">
        <Segmented
          id="hist"
          value={String(s.clipHistoryLimit)}
          onChange={(v) => s.set({ clipHistoryLimit: +v })}
          options={["50", "200", "1000"].map((v) => ({ value: v, label: v }))}
        />
      </Row>
      <Row label="Link previews" hint="Fetch titles & icons for saved links. Off means no network requests at all.">
        <Toggle checked={s.linkPreviews} onChange={(v) => s.set({ linkPreviews: v })} />
      </Row>
      <Row label="Clear clipboard history" hint="Pinned clips and clips filed in folders are kept.">
        <Button size="sm" tone="danger" onClick={() => (clearClips(true), toast("Clipboard history cleared"))}>
          Clear
        </Button>
      </Row>
      <div className="flex items-start gap-2 pt-3 text-[11px] leading-relaxed text-ink-3">
        <Shield size={13} className="mt-0.5 shrink-0 text-good" />
        Everything stays on this PC in your app-data folder. No accounts, no analytics, no tracking.
      </div>
    </div>
  );
}

function Shortcuts() {
  const rows: [string, ReactNode][] = [
    ["Open / close island", <><Kbd>Ctrl</Kbd> <Kbd>Alt</Kbd> <Kbd>Space</Kbd></>],
    ["Quick add task", <><Kbd>Ctrl</Kbd> <Kbd>Alt</Kbd> <Kbd>T</Kbd></>],
    ["Play / pause music", <><Kbd>Ctrl</Kbd> <Kbd>Alt</Kbd> <Kbd>P</Kbd></>],
    ["Next song", <><Kbd>Ctrl</Kbd> <Kbd>Alt</Kbd> <Kbd>N</Kbd></>],
    ["Previous song", <><Kbd>Ctrl</Kbd> <Kbd>Alt</Kbd> <Kbd>Shift</Kbd> <Kbd>N</Kbd></>],
    ["Like the song playing", <><Kbd>Ctrl</Kbd> <Kbd>Alt</Kbd> <Kbd>Shift</Kbd> <Kbd>H</Kbd></>],
    ["Open Discover", <><Kbd>Ctrl</Kbd> <Kbd>Alt</Kbd> <Kbd>D</Kbd></>],
    ["In Discover: play / pause · previous / next · like · lyrics", <><Kbd>Space</Kbd> · <Kbd>Shift</Kbd> <Kbd>←</Kbd> <Kbd>→</Kbd> · <Kbd>L</Kbd> · <Kbd>Y</Kbd></>],
    ["Teleprompter start / pause", <><Kbd>Ctrl</Kbd> <Kbd>Alt</Kbd> <Kbd>R</Kbd></>],
    ["Let pet roam / call home", <><Kbd>Ctrl</Kbd> <Kbd>Alt</Kbd> <Kbd>B</Kbd></>],
    ["Minimize / restore island", <><Kbd>Ctrl</Kbd> <Kbd>Alt</Kbd> <Kbd>M</Kbd></>],
    ["Pet leaves the island", "Drag it out with the mouse"],
    ["Switch tabs", <><Kbd>←</Kbd> <Kbd>→</Kbd> · <Kbd>1</Kbd> – <Kbd>9</Kbd> · <Kbd>Ctrl</Kbd> <Kbd>Tab</Kbd></>],
    ["Switch folder", <><Kbd>Alt</Kbd> <Kbd>1</Kbd> – <Kbd>9</Kbd> · <Kbd>Alt</Kbd> <Kbd>0</Kbd> all</>],
    ["New doc", <><Kbd>Ctrl</Kbd> <Kbd>N</Kbd> in Library</>],
    ["Search Library", <><Kbd>Ctrl</Kbd> <Kbd>F</Kbd></>],
    ["Jump to the text box", <Kbd>/</Kbd>],
    ["All shortcuts overlay", <Kbd>?</Kbd>],
    ["Settings", <><Kbd>Ctrl</Kbd> <Kbd>,</Kbd></>],
    ["Close", <Kbd>Esc</Kbd>],
    ["Volume", "Scroll over the island"],
  ];
  return (
    <div className="divide-y divide-white/6">
      <Row label="Lines and colour picker" hint="Your screenshots, what you copied, both at once, and the colour picker. Click one and press new keys; if another app already uses the keys, it says so here.">
        <LineKeysEditor />
      </Row>
      {rows.map(([l, k]) => (
        <div key={l} className="flex items-center justify-between py-2 text-[12.5px]">
          <span className="text-ink-2">{l}</span>
          <span className="flex items-center gap-1 text-[11px] text-ink-3">{k}</span>
        </div>
      ))}
    </div>
  );
}

function About() {
  const [beta, setBeta] = useState<BetaInfo | null>(null);
  const [version, setVersion] = useState("");
  // Tap the version number seven times (within a few seconds) to reveal the license-key box.
  const [reveal, setReveal] = useState(false);
  const taps = useRef<number[]>([]);
  const tapVersion = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 4000), now];
    if (taps.current.length >= 7) setReveal(true);
  };
  useEffect(() => {
    void api.betaInfo().then(setBeta);
    void getVersion()
      .then(setVersion)
      .catch(() => {});
  }, []);
  return (
    <div className="space-y-3 text-[12px] leading-relaxed text-ink-2">
      <div className="flex items-center gap-3">
        <motion.div initial={{ scale: 0.7, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={bouncy}>
          <Logo size={52} />
        </motion.div>
        <div>
          <div className="flex items-center gap-2 font-display text-[16px] font-semibold text-ink">
            My Island
            {beta?.beta && <span className="rounded-full bg-[var(--accent)]/20 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--accent-ink)] uppercase">Test build</span>}
          </div>
          <div onClick={tapVersion} className="text-[11px] text-ink-3 select-none">{version ? `Version ${version}` : " "}</div>
        </div>
      </div>
      {beta?.beta && (
        <div className="flex items-center gap-3 rounded-2xl bg-white/[0.045] p-3 ring-1 ring-white/[0.06]">
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-semibold text-ink">
              {beta.daysLeft !== null && beta.daysLeft >= 0 ? `${beta.daysLeft} day${beta.daysLeft === 1 ? "" : "s"} left in this test` : "Test period"}
            </div>
            <div className="text-[11px] text-ink-3">Runs until {beta.expires}. Your feedback shapes the real release.</div>
          </div>
          {beta.feedbackUrl && (
            <Button size="sm" tone="accent" onClick={() => void api.openUrl(beta.feedbackUrl!)}>
              Send feedback
            </Button>
          )}
        </div>
      )}
      <p>A Dynamic Island for Windows: music, focus, tasks, a stash for everything you need nearby, and a little friend who cheers you on.</p>
      <UpdateRow />
      <div className="flex items-center gap-3 rounded-2xl bg-white/[0.045] p-3 ring-1 ring-white/[0.06]">
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold text-ink">What's new</div>
          <div className="text-[11px] text-ink-3">{version ? `What changed in ${version}.` : "What changed in this version."}</div>
        </div>
        <Button size="sm" onClick={() => void openWhatsNew(version || undefined)}>
          Release notes
        </Button>
      </div>
      <LicenseRow reveal={reveal} />
      <div className="flex items-center gap-3 rounded-2xl bg-white/[0.045] p-3 ring-1 ring-white/[0.06]">
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold text-ink">Interactive tutorial</div>
          <div className="text-[11px] text-ink-3">Short hands-on levels for every tab, button and setting.</div>
        </div>
        <Button size="sm" tone="accent" onClick={() => {
            const i = useIsland.getState();
            i.set({ settingsOpen: false });
            i.setActive("learn");
          }}>
          Open Learn
        </Button>
      </div>
      <div className="flex items-center gap-3 rounded-2xl bg-white/[0.045] p-3 ring-1 ring-white/[0.06]">
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold text-ink">Support My Island</div>
          <div className="text-[11px] text-ink-3">It's made by one person. A sponsorship keeps it free and improving.</div>
        </div>
        <Button size="sm" onClick={() => void api.openUrl(SPONSOR_URL)}>
          <Heart size={12} className="text-pink" fill="currentColor" fillOpacity={0.3} /> Sponsor
        </Button>
      </div>
      <p className="text-ink-3">Tip: right-click the tray icon to re-center the island if you change display layouts.</p>
    </div>
  );
}

/** Where "Sponsor" goes (GitHub Sponsors, or Ko-fi / Buy Me a Coffee). */
const SPONSOR_URL = "https://github.com/sponsors/Kousal29";


function NowPlaying() {
  const s = useSettings();
  const t = (key: "npInPill" | "npPillTitle" | "npBars" | "npWhenPaused" | "npScrollVolume" | "npBackdrop" | "npSeek" | "npVolume") => (
    <Toggle checked={s[key] ?? true} onChange={(v) => s.set({ [key]: v })} />
  );
  return (
    <div className="divide-y divide-white/6">
      <div className="pb-1 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">On the closed island</div>
      <Row label="Show what's playing" hint="The artwork and title on the closed island while music plays.">
        {t("npInPill")}
      </Row>
      <Row label="Song title" hint="Off: just the artwork and the bars, for a smaller island.">
        {t("npPillTitle")}
      </Row>
      <Row label="Equalizer bars">{t("npBars")}</Row>
      <Row label="While paused" hint="Keep the card on the closed island when the music is paused.">
        {t("npWhenPaused")}
      </Row>
      <Row label="Scroll for volume" hint="Scroll on the closed island to turn the volume up or down.">
        {t("npScrollVolume")}
      </Row>
      <div className="pt-3 pb-1 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Opened</div>
      <Row label="Artwork backdrop" hint="The blurred cover behind the player. Off is calmer and a little lighter on the graphics card.">
        {t("npBackdrop")}
      </Row>
      <Row label="Seek bar">{t("npSeek")}</Row>
      <Row label="Volume slider">{t("npVolume")}</Row>
    </div>
  );
}

function WorkshopSettings() {
  const w = useWorkshop();
  const set = w.setPrefs;
  const [custom, setCustom] = useState("");
  const order = w.fanOrder;
  const move = (id: ActionId, by: number) => {
    const i = order.indexOf(id);
    const j = i + by;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    set({ fanOrder: next });
  };
  return (
    <div className="divide-y divide-white/6">
      <Heading>Tools tab</Heading>
      <Row label="Colours in Tools" hint="A Colours tab in Tools with every colour you picked, in HEX, RGB and HSL, and lighter or darker shades. The picker (Ctrl+Alt+K, or Colour on the quick bar) works either way.">
        <Toggle checked={!!useSettings((s) => s.toolsColours)} onChange={(v) => useSettings.getState().set({ toolsColours: v })} />
      </Row>
      <Heading>Dragging files onto the notch</Heading>
      <Row label="Fan out when dragging files" hint="Dragging pictures or PDFs to the island opens the Workshop. Off: files go straight to Library.">
        <Toggle checked={w.fanOnDrag} onChange={(v) => set({ fanOnDrag: v })} />
      </Row>
      <Row label="Dropped on the pet" hint="What happens when you drop in the middle instead of on an action.">
        <Segmented
          id="ws-center"
          value={w.centerAction}
          onChange={(v) => set({ centerAction: v })}
          options={[
            { value: "stash", label: "Keep" },
            { value: "shrink", label: "Shrink" },
            { value: "convert", label: "Convert" },
          ]}
        />
      </Row>
      <div className="py-2.5">
        <div className="text-[12.5px] font-medium text-ink">Actions in the fan</div>
        <div className="mb-2 text-[11px] text-ink-3">Turn them on or off, and set the order. The fan shows up to five that fit the files.</div>
        <div className="space-y-1">
          {order.map((id, i) => {
            const a = FAN_ACTIONS[id];
            const hidden = w.fanHidden.includes(id);
            return (
              <div key={id} className="flex items-center gap-2 rounded-xl bg-white/[0.035] px-2.5 py-1.5">
                <div className={cx("min-w-0 flex-1", hidden && "opacity-45")}>
                  <div className="text-[12px] font-medium text-ink">{a.label}</div>
                  <div className="truncate text-[10.5px] text-ink-3">{a.description}</div>
                </div>
                <IconButton label="Move up" onClick={() => move(id, -1)} disabled={i === 0}>
                  <ArrowUp size={12} />
                </IconButton>
                <IconButton label="Move down" onClick={() => move(id, 1)} disabled={i === order.length - 1}>
                  <ArrowDown size={12} />
                </IconButton>
                <Toggle checked={!hidden} onChange={(v) => set({ fanHidden: v ? w.fanHidden.filter((x) => x !== id) : [...w.fanHidden, id] })} />
              </div>
            );
          })}
        </div>
      </div>
      <Heading>What the jobs make</Heading>
      <Row label="Shrink, first choice" hint="Used when you drop straight on Shrink.">
        <Segmented
          id="ws-shrink"
          value={w.shrinkDefault}
          onChange={(v) => set({ shrinkDefault: v })}
          options={[
            { value: "balanced", label: "Balanced" },
            { value: "small", label: "Smallest" },
            { value: "best", label: "Best" },
          ]}
        />
      </Row>
      <div className="py-2.5">
        <div className="text-[12.5px] font-medium text-ink">"Shrink to under…" sizes</div>
        <div className="mb-2 text-[11px] text-ink-3">For upload limits: the picture is made just small enough.</div>
        <div className="flex flex-wrap items-center gap-1.5">
          {w.targets.map((t) => (
            <span key={t} className="flex items-center gap-1 rounded-full bg-white/8 py-0.5 pr-1 pl-2.5 text-[11.5px] text-ink">
              Under {kb(t)}
              <button className="grid h-4 w-4 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink" title="Remove" onClick={() => set({ targets: w.targets.filter((x) => x !== t) })}>
                <X size={10} />
              </button>
            </span>
          ))}
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/[^0-9.]/g, ""))}
            onKeyDown={(e) => {
              const n = parseFloat(custom);
              if (e.key !== "Enter" || !n) return;
              const bytes = Math.round(n < 50 ? n * 1_000_000 : n * 1000);
              set({ targets: [...new Set([...w.targets, bytes])].sort((a, b) => b - a).slice(0, 4) });
              setCustom("");
            }}
            placeholder="Add: 2 (MB) or 300 (KB)"
            className="w-[150px] rounded-full bg-black/30 px-2.5 py-0.5 text-[11.5px] text-ink ring-1 ring-white/10 outline-none placeholder:text-ink-4 focus:ring-[var(--accent)]"
          />
        </div>
      </div>
      <Row label="Keep PNG as PNG" hint="Shrinking a PNG photo usually turns it into a much smaller JPG. On: it stays a PNG (pictures with transparency always do).">
        <Toggle checked={w.keepFormat} onChange={(v) => set({ keepFormat: v })} />
      </Row>
      <Row label="Convert, first choice">
        <Segmented
          id="ws-convert"
          value={w.convertDefault}
          onChange={(v) => set({ convertDefault: v })}
          options={[
            { value: "jpg", label: "JPG" },
            { value: "png", label: "PNG" },
            { value: "webp", label: "WEBP" },
          ]}
        />
      </Row>
      <Row label="JPG quality" hint="For conversions and pictures put into PDFs.">
        <div className="flex w-[160px] items-center gap-2">
          <Slider className="flex-1" value={(w.jpegQuality - 50) / 50} onChange={(v) => set({ jpegQuality: Math.round(50 + v * 50) })} label="JPG quality" />
          <span className="tabular w-7 text-right text-[11px] text-ink-3">{w.jpegQuality}</span>
        </div>
      </Row>
      <Row label="PDF pages as pictures" hint="Resolution when turning PDF pages into PNG or JPG.">
        <Segmented
          id="ws-dpi"
          value={String(w.pdfDpi)}
          onChange={(v) => set({ pdfDpi: Number(v) })}
          options={[
            { value: "96", label: "Screen" },
            { value: "150", label: "Sharp" },
            { value: "300", label: "Print" },
          ]}
        />
      </Row>
      <Heading>When they're done</Heading>
      <Row label="Save results" hint={w.outDir ? w.outDir : "Next to the original file, under a new name. Nothing is ever overwritten."}>
        <div className="flex gap-1.5">
          {w.outDir && (
            <Button size="sm" tone="ghost" onClick={() => set({ outDir: "" })}>
              Next to original
            </Button>
          )}
          <Button
            size="sm"
            onClick={async () => {
              const dir = await openDialog({ directory: true }).catch(() => null);
              if (typeof dir === "string") set({ outDir: dir });
            }}
          >
            {w.outDir ? "Change folder" : "Choose a folder"}
          </Button>
        </div>
      </Row>
      <Row label="Open the folder when done">
        <Toggle checked={w.revealWhenDone} onChange={(v) => set({ revealWhenDone: v })} />
      </Row>
      <Row label="Workshop history" hint="The Recent jobs list, picked colours and phone activity. Your files are never touched.">
        <ConfirmButton
          label="Clear history"
          confirm="Click again to clear"
          onConfirm={() => {
            useWorkshop.setState({ recent: [] });
            useColors.setState({ history: [], current: null });
            usePhone.setState({ log: [] });
            toast("Workshop history cleared");
          }}
        />
      </Row>
      <Row label="In File Explorer's right-click menu" hint={'Right-click a picture or PDF → "Open in My Island Workshop". On Windows 11 it\'s under "Show more options".'}>
        <Toggle checked={w.explorerMenu} onChange={(v) => set({ explorerMenu: v })} />
      </Row>
      <Row label="Result stays on the island">
        <Segmented
          id="ws-result"
          value={String(w.resultMs)}
          onChange={(v) => set({ resultMs: Number(v) })}
          options={[
            { value: "5000", label: "5 s" },
            { value: "9000", label: "9 s" },
            { value: "15000", label: "15 s" },
          ]}
        />
      </Row>
    </div>
  );
}

/** The screenshot line and the copied line: how they hang, how big, and their shortcuts. */
function LinesSettings() {
  const line = useSettings((s) => s.clothesline);
  const lineMs = useSettings((s) => s.clotheslineMs);
  const lineCount = useSettings((s) => s.clotheslineCount ?? 6);
  const lineBig = useSettings((s) => !!s.lineBig);
  const clipOnCopy = useSettings((s) => s.clipLineOnCopy);
  return (
    <div className="divide-y divide-white/6">
      <Heading>Screenshots line</Heading>
      <Row label="Clothesline for screenshots" hint="New screenshots hang under the island for a moment: drag one into a chat, copy its text or shrink it. Its shortcut (below) shows the line any time. Needs pictures on in Privacy → clipboard.">
        <Toggle checked={line} onChange={(v) => useSettings.getState().set({ clothesline: v })} />
      </Row>
      {line && (
        <Row label="Pictures on the line" hint="At once; scroll the line or use its arrows for older ones. The side deck shows a couple fewer.">
          <Segmented
            id="line-count"
            value={String(lineCount)}
            onChange={(v) => useSettings.getState().set({ clotheslineCount: Number(v) })}
            options={(useSettings.getState().lineBig ? ["4", "6", "8", "10", "12", "16"] : ["3", "4", "5", "6", "8"]).map((n) => ({ value: n, label: n }))}
          />
        </Row>
      )}
      <Heading>Both lines</Heading>
      <Row label="Big lines" hint="The screenshot and clipboard lines stretch across the whole width of your screen, with bigger pictures and notes and room for more of them (up to 16). With the island at the top.">
        <Toggle checked={lineBig} onChange={(v) => useSettings.getState().set(v ? { lineBig: true } : { lineBig: false, clotheslineCount: Math.min(8, lineCount) })} />
      </Row>
      {line && (
        <Row label="Line stays down for">
          <Segmented
            id="line-ms"
            value={String(lineMs)}
            onChange={(v) => useSettings.getState().set({ clotheslineMs: Number(v) })}
            options={[
              { value: "5000", label: "5 s" },
              { value: "8000", label: "8 s" },
              { value: "15000", label: "15 s" },
            ]}
          />
        </Row>
      )}
      <Row label="Shortcuts for the lines" hint="Click one, then press the keys you want (with Ctrl, Alt or Win). Backspace turns it off, Esc keeps it as it was.">
        <LineKeysEditor />
      </Row>
      <Heading>Copied line</Heading>
      <Row label="Clipboard line drops down when I copy" hint="Off: it only comes when you press its shortcut. What you copy (text, links, colours) hangs as notes; click one to copy it again, drag it into any app.">
        <Toggle checked={clipOnCopy} onChange={(v) => useSettings.getState().set({ clipLineOnCopy: v })} label="Drop down when I copy" />
      </Row>
    </div>
  );
}

type SettingKey = keyof typeof DEFAULT_SETTINGS;
/** What each section's Reset puts back. */
const SECTION_RESET: Record<string, { keys: SettingKey[]; extra?: () => void }> = {
  quickbar: { keys: ["quickBarOn", "quickBar"] },
  general: { keys: ["expandOnHover", "hoverDelay", "collapseDelay", "autohideFullscreen", "sounds", "volumeHud", "autoUpdate", "reduceMotion"] },
  appearance: { keys: ["placement", "islandStyle", "livingNotch", "livingNotchFollow", "livingNotchColor", "motionSpeed", "notchSize", "minimized", "slimSize", "panelSize", "accent", "useArtworkAccent", "pillOpacity", "panelOpacity", "glowStrength", "glowBeat", "beatFace", "showClock", "showPetInPill"] },
  nowplaying: { keys: ["npInPill", "npPillTitle", "npBars", "npWhenPaused", "npScrollVolume", "npBackdrop", "npSeek", "npVolume"] },
  awake: { keys: ["keepAwake", "keepAwakeScreen", "keepAwakeFor", "keepAwakeUntil", "keepAwakeLowBattery", "keepAwakeCup"] },
  lines: { keys: ["clothesline", "clotheslineMs", "clotheslineCount", "lineBig", "lineKeys", "clipLineOnCopy"] },
  workshop: { keys: ["toolsColours"], extra: () => useWorkshop.getState().resetPrefs() },
  modules: { keys: ["moduleOrder", "tabOrder", "disabledModules", "home"] },
  notifications: { keys: ["mirrorNotifications", "alertRetention", "sessionRetention", "lockKeysHud", "capsBadge"] },
  pet: { keys: ["petEnabled", "petHome", "agentPetsWithoutMochi", "petEyesFollow", "agentDock"] },
  privacy: { keys: ["hidePetFromCapture", "hideIslandFromCapture", "clipboardCapture", "clipboardImages", "clipHistoryLimit", "linkPreviews"] },
};

/** The three line shortcuts: click one and press the new keys. */
function LineKeysEditor() {
  const saved = useSettings((s) => s.lineKeys);
  const errors = useLineKeyErrors();
  const [rec, setRec] = useState<LineKey | null>(null);
  const keys = { ...DEFAULT_LINE_KEYS, ...(saved ?? {}) };
  useEffect(() => {
    if (!rec) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setRec(null);
      const next = e.key === "Backspace" || e.key === "Delete" ? "" : comboOf(e);
      if (next === null) return;
      // The same keys on another line move here.
      const out = { ...keys };
      (Object.keys(out) as LineKey[]).forEach((k) => out[k] === next && next && (out[k] = ""));
      out[rec] = next;
      useSettings.getState().set({ lineKeys: out });
      setRec(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [rec, saved]);
  return (
    <div className="flex flex-col items-end gap-1">
      {(Object.keys(LINE_KEY_LABELS) as LineKey[]).map((k) => (
        <div key={k} className="flex items-center gap-2">
          <span className="text-[11px] text-ink-3">{LINE_KEY_LABELS[k]}</span>
          <button
            onClick={() => setRec(rec === k ? null : k)}
            title={errors[k] ?? "Click, then press the new keys"}
            className={cx(
              "min-w-[104px] rounded-lg px-2.5 py-1 text-[11px] font-semibold tabular ring-1 transition-colors",
              rec === k ? "bg-[var(--accent)]/20 text-ink ring-[var(--accent)]" : errors[k] ? "bg-[#ff6b6b]/10 text-[#ff9b9b] ring-[#ff6b6b]/40" : "bg-white/[0.06] text-ink-2 ring-white/10 hover:text-ink",
            )}
          >
            {rec === k ? "Press keys…" : prettyKey(keys[k])}
          </button>
        </div>
      ))}
      {Object.values(errors).some(Boolean) && <span className="text-[10.5px] text-[#ff9b9b]">{Object.values(errors).find(Boolean)}: pick other keys.</span>}
    </div>
  );
}

/** A two-step button: the first click asks, the second does it (or it settles back). */
function QuickOnlyWhenRelevant() {
  const q = useContext(SearchQuery);
  return !q || matches(q, "quick bar buttons order") ? <QuickBarEditor /> : null;
}

/** The quick bar's buttons: which show, in what order (shown ones first, in bar order). */
function QuickBarEditor() {
  const list = (useSettings((s) => s.quickBar) ?? DEFAULT_QUICK) as QuickId[];
  const set = (quickBar: QuickId[]) => useSettings.getState().set({ quickBar });
  const rows: QuickId[] = [...list, ...ALL_QUICK.filter((id) => !list.includes(id))];
  const move = (id: QuickId, by: number) => {
    const i = list.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    set(next);
  };
  return (
    <div className="space-y-1 py-2.5">
      {rows.map((id) => {
        const q = QUICK[id];
        const on = list.includes(id);
        const i = list.indexOf(id);
        return (
          <div key={id} className={cx("flex items-center gap-2.5 rounded-xl px-2.5 py-1.5", on ? "bg-white/[0.04]" : "opacity-60")}>
            <span className="grid h-7 w-7 place-items-center rounded-full bg-[#0b0b0f] ring-1 ring-white/10" style={{ color: q.color }}>
              <q.icon size={14} />
            </span>
            <span className="flex-1 text-[12px] text-ink">{q.label}</span>
            <IconButton label="Move left" disabled={!on || i === 0} onClick={() => move(id, -1)}>
              <ArrowUp size={13} />
            </IconButton>
            <IconButton label="Move right" disabled={!on || i === list.length - 1} onClick={() => move(id, 1)}>
              <ArrowDown size={13} />
            </IconButton>
            <Toggle checked={on} onChange={(v) => set(v ? [...list, id] : list.filter((x) => x !== id))} label={`Show ${q.label}`} />
          </div>
        );
      })}
      <div className="px-1 pt-1 text-[10.5px] text-ink-4">Up and down set the order on the bar, left to right.</div>
    </div>
  );
}

function KeepAwakeSettings() {
  const s = useSettings();
  // Tick once a minute so "until 6:45 PM · 1 h 20 min left" stays true.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!s.keepAwake || !s.keepAwakeUntil) return;
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, [s.keepAwake, s.keepAwakeUntil]);
  const left = s.keepAwakeUntil ? Math.max(0, s.keepAwakeUntil - Date.now()) : 0;
  const mins = Math.ceil(left / 60_000);
  const status = !s.keepAwake
    ? "Off. Windows sleeps and turns the screen off as usual."
    : s.keepAwakeUntil
      ? `On until ${new Date(s.keepAwakeUntil).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · ${mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`} left`
      : "On until you turn it off.";
  return (
    <div className="divide-y divide-white/6">
      <Row label="Keep awake" hint={status}>
        <Toggle checked={s.keepAwake} onChange={setKeepAwake} />
      </Row>
      <Row label="For how long" hint="Changing it while it's on starts the time again from now.">
        <Segmented
          id="awake-for"
          value={String(s.keepAwakeFor)}
          onChange={(v) => {
            s.set({ keepAwakeFor: Number(v) });
            if (useSettings.getState().keepAwake) setKeepAwake(true);
          }}
          options={[
            { value: "30", label: "30 min" },
            { value: "60", label: "1 h" },
            { value: "120", label: "2 h" },
            { value: "240", label: "4 h" },
            { value: "0", label: "Until off" },
          ]}
        />
      </Row>
      <Row label="Screen stays on too" hint="Off: the screen can still turn off, but the PC keeps running (downloads, renders, calls).">
        <Toggle checked={s.keepAwakeScreen} onChange={(v) => s.set({ keepAwakeScreen: v })} />
      </Row>
      <Row label="On battery, stop at" hint="So a laptop that isn't plugged in doesn't run itself flat.">
        <Segmented
          id="awake-battery"
          value={String(s.keepAwakeLowBattery)}
          onChange={(v) => s.set({ keepAwakeLowBattery: Number(v) })}
          options={[
            { value: "10", label: "10%" },
            { value: "20", label: "20%" },
            { value: "30", label: "30%" },
            { value: "0", label: "Never" },
          ]}
        />
      </Row>
      <Row label="Show a cup on the notch" hint="A little coffee cup next to the clock while it's on.">
        <Toggle checked={s.keepAwakeCup} onChange={(v) => s.set({ keepAwakeCup: v })} />
      </Row>
    </div>
  );
}

function ConfirmButton({ label, confirm, onConfirm, tone = "ghost" }: { label: string; confirm: string; onConfirm: () => void; tone?: "ghost" | "danger" }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 3500);
    return () => clearTimeout(t);
  }, [sure]);
  return (
    <Button
      size="sm"
      tone={sure ? "danger" : tone}
      onClick={() => {
        if (!sure) return setSure(true);
        setSure(false);
        onConfirm();
      }}
    >
      <RotateCcw size={12} /> {sure ? confirm : label}
    </Button>
  );
}

/** Under each section: put just this section back to how it came. */
function SectionReset({ id, label }: { id: string; label: string }) {
  const r = SECTION_RESET[id];
  if (!r) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-white/6 pt-3 pb-1">
      <ConfirmButton
        label={`Reset ${label}`}
        confirm="Click again to reset"
        onConfirm={() => {
          if (r.keys.length) resetSettings(r.keys);
          r.extra?.();
          toast(`${label} reset`);
        }}
      />
      {id === "general" && (
        <ConfirmButton
          label="Reset everything"
          confirm="Click again: all settings"
          tone="danger"
          onConfirm={() => {
            resetAllSettings();
            useWorkshop.getState().resetPrefs();
            toast("Every setting is back to how it came");
          }}
        />
      )}
    </div>
  );
}

const SECTIONS = [
  { id: "general", label: "General", icon: Settings2, View: General, group: "The notch" },
  { id: "appearance", label: "Appearance", icon: Palette, View: Appearance, group: "The notch" },
  { id: "quickbar", label: "Quick bar", icon: Zap, View: QuickBarSettings, group: "The notch" },
  { id: "nowplaying", label: "Now playing", icon: Music2, View: NowPlaying, group: "The notch" },
  { id: "awake", label: "Keep awake", icon: Coffee, View: KeepAwakeSettings, group: "The notch" },
  { id: "lines", label: "Hanging lines", icon: Cable, View: LinesSettings, group: "Features" },
  { id: "workshop", label: "Tools", icon: Hammer, View: WorkshopSettings, group: "Features" },
  { id: "pet", label: "Pet", icon: PawPrint, View: PetSettings, group: "Features" },
  { id: "notifications", label: "Notifications", icon: Bell, View: Notifications, group: "Features" },
  { id: "workspaces", label: "Folders", icon: FolderKanban, View: Workspaces, group: "Your setup" },
  { id: "modules", label: "Modules", icon: LayoutGrid, View: Modules, group: "Your setup" },
  { id: "privacy", label: "Privacy", icon: Eye, View: Privacy, group: "Your setup" },
  { id: "shortcuts", label: "Shortcuts", icon: Keyboard, View: Shortcuts, group: "Your setup" },
  { id: "about", label: "About", icon: Info, View: About, group: "Your setup" },
];

export function SettingsView() {
  const section = useIsland((s) => s.settingsSection);
  const setSection = (id: string) => {
    setQuery("");
    useIsland.getState().set({ settingsSection: id });
  };
  const [query, setQuery] = useState("");
  const q = query.trim();
  const S = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const groups = [...new Set(SECTIONS.map((s) => s.group))];
  return (
    <div className="flex h-full gap-3">
      <nav className="scroll flex w-[150px] shrink-0 flex-col gap-0.5 pt-0.5 pr-0.5">
        {/* Find any setting by what it's called or what it does. */}
        <label className="mb-1 flex items-center gap-1.5 rounded-xl bg-white/[0.05] px-2.5 py-1.5 ring-1 ring-white/[0.06] focus-within:ring-[var(--accent)]/60">
          <Search size={12} className="shrink-0 text-ink-4" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && query && (e.stopPropagation(), setQuery(""))}
            placeholder="Search settings"
            className="min-w-0 flex-1 bg-transparent text-[12px] text-ink outline-none placeholder:text-ink-4"
          />
          {query && (
            <button title="Clear" onClick={() => setQuery("")} className="text-ink-4 hover:text-ink-2">
              <X size={11} />
            </button>
          )}
        </label>
        {groups.map((g) => (
          <div key={g} className="flex flex-col gap-0.5">
            <div className="px-2.5 pt-2 pb-0.5 text-[9.5px] font-semibold tracking-wide text-ink-4 uppercase">{g}</div>
            {SECTIONS.filter((s) => s.group === g).map((s) => (
              <button
                key={s.id}
                onClick={() => setSection(s.id)}
                className={cx("relative flex items-center gap-2 rounded-xl px-2.5 py-[4px] text-left text-[12.5px] transition-colors", !q && section === s.id ? "text-ink" : "text-ink-3 hover:text-ink-2")}
              >
                {!q && section === s.id && <motion.span layoutId="settings-nav" transition={spring} className="absolute inset-0 rounded-xl bg-white/9" />}
                <s.icon size={14} className="relative" />
                <span className="relative">{s.label}</span>
              </button>
            ))}
          </div>
        ))}
        <div className="mt-auto flex items-center gap-1.5 whitespace-nowrap px-2.5 pt-2 pb-1 text-[10.5px] text-ink-4">
          <Monitor size={11} /> Saves as you go
        </div>
      </nav>
      <div className="scroll fade-y min-w-0 flex-1 px-1.5 pr-2">
        {q ? (
          // Every section's matching rows, under the section's name.
          <SearchQuery.Provider value={q}>
            <div className="settings-search py-1">
              {SECTIONS.map((s) => (
                <section key={s.id} className="settings-sec">
                  <button onClick={() => setSection(s.id)} className="flex items-center gap-1.5 pt-3 pb-1 text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase hover:text-ink">
                    <s.icon size={11} /> {s.label}
                  </button>
                  <div className="settings-sec-body">
                    <s.View />
                  </div>
                </section>
              ))}
              <div className="settings-none py-10 text-center text-[12px] text-ink-4">Nothing matches “{q}”.</div>
            </div>
          </SearchQuery.Provider>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div key={section} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.16 }} className="py-1">
              <S.View />
              <SectionReset id={S.id} label={S.label} />
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

export const SETTINGS_SIZE = { w: 640, h: 440 };

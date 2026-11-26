import { Bell, Bot, Eye, FolderKanban, Keyboard, LayoutGrid, MonitorUp, Palette, PanelBottom, PawPrint, Settings2 } from "lucide-react";
import { useSettings } from "../../state/settings";
import { onBus, onChange } from "../watch";
import type { Level } from "../types";
import { B, CONTENT, css, K, row, text } from "../ui";

export const AGENT_LEVELS: Level[] = [
  {
    id: "agents",
    title: "Coding agents",
    blurb: "Connect Claude Code, Codex, Cursor and more; answer them from the notch",
    group: "Agents",
    icon: Bot,
    steps: [
      {
        tab: "agents",
        target: CONTENT,
        place: "inside",
        title: "Your agents, live",
        body: "Every coding agent you run shows up here as a session: what it's doing, the steps it took, the files it changed, and its last reply. Finished ones move to “Earlier today”.",
      },
      {
        tab: "agents",
        target: text("Your agents", 1),
        title: "Connect an agent",
        body: "Claude Code, Codex, Copilot, Cursor, OpenCode, Gemini CLI, Antigravity, Windsurf, Cline, Aider and ZCode. Press Connect and My Island adds a small hook to that agent's config (with a backup). Disconnect removes it.",
      },
      {
        tab: "agents",
        target: css('[aria-label="Re-check connections"]'),
        title: "Re-check",
        body: "If you installed or changed an agent, this looks again. Status chips say live, Connected, Via endpoint or Not found.",
      },
      {
        tab: "agents",
        target: text("Any other agent or script", 1),
        title: "Anything else",
        body: "Any tool or script can report in with one web call. Copy the example curl and adapt it.",
      },
      {
        tab: "agents",
        title: "Approve from the notch",
        body: (
          <>
            When an agent needs permission, the pill asks right there: <B>Deny</B>, <B>Allow</B> or <B>Always allow</B>, with the command or diff shown. Questions come with answer buttons. You have 110 seconds, then the agent asks in its own window. Nothing to switch to.
          </>
        ),
      },
      {
        tab: "agents",
        title: "Several at once",
        body: "With more than one session, scroll or swipe on the closed pill to step through them (+N shows how many). Click a “needs you” chip to jump to that agent's window.",
      },
      {
        tab: "agents",
        target: CONTENT,
        place: "inside",
        title: "Per-session actions",
        body: (
          <>
            Filter All / Needs me / Working / Done. Expand steps to see diffs and open the changed file. Hover for <B>Dismiss</B>. The bell-off icon on an agent keeps its sessions out of the notch.
          </>
        ),
      },
      {
        tab: "agents",
        target: css('[title="Choose this agent\'s pet"]'),
        title: "A pet per agent",
        body: "Tap Pet to change an agent's character: a cat, dog, panda or orb in any colour, or a simple bot, so you can tell agents apart at a glance. Agent pets go by their agent's name.",
      },
    ],
  },
  {
    id: "dock",
    title: "Agent pets on your desktop",
    blurb: "Pets that stand above your taskbar and ask for approval",
    group: "Agents",
    icon: PanelBottom,
    steps: [
      {
        tab: "agents",
        target: text("Pets on the desktop", 2),
        title: "Turn it on",
        body: "Live agents stand above your taskbar with a speech bubble saying what they're doing. A pet that needs you hops and offers Allow / Deny right there.",
        try: { hint: "Switch it on", watch: onChange(useSettings, (s) => s.agentDock, (a) => a === true) },
      },
      {
        tab: "agents",
        title: "Click, hover, drag",
        body: (
          <>
            <B>Click</B> a pet to jump to its agent's window. <B>Hover</B> it for a small eye-off badge that hides just that pet until its session ends. <B>Drag</B> anywhere on them to move the group; the spot is remembered.
          </>
        ),
      },
      {
        tab: "agents",
        title: "The little toolbar",
        body: (
          <>
            Hover the group and a bar fades in above it: <B>Corner</B> sends them back to the bottom-right, <B>To island</B> turns the desktop pets off.
          </>
        ),
      },
      {
        tab: "agents",
        title: "Another way",
        body: "Drag an agent's avatar out of its session card and drop it on the desktop. Finished agents cheer for ten seconds and leave.",
      },
    ],
  },
  {
    id: "pet",
    title: "Meet your pet",
    blurb: "Feed, pet, play and grow your companion",
    group: "Pets",
    icon: PawPrint,
    steps: [
      {
        tab: "pet",
        target: CONTENT,
        place: "inside",
        title: "Your companion",
        body: "A cat, dog, panda or orb that reacts to what you do. It levels up as you finish tasks and focus sessions, and has moods, a day/night scene and its own sounds. Its name shows under it on Home.",
      },
      {
        tab: "pet",
        target: "pet-pet",
        title: "Pet it",
        body: "Click the pet (or this button) for hearts. Rename it by clicking its name.",
        try: { hint: "Pet your pet", watch: onBus("pet:petted") },
      },
      {
        tab: "pet",
        target: "pet-meters",
        title: "Meters",
        body: "Fullness (Charge, for an orb), Happiness and Energy change over time and with what you do. The XP bar shows its level; new levels unlock accessories.",
      },
      {
        tab: "pet",
        target: "pet-feed",
        title: "Feed it",
        body: "Each species has its own food: fish for a cat, a bone for a dog, bamboo for a panda, and an orb charges up (with stardust as a treat). If it's already full it'll tell you.",
        try: { hint: "Pick a food (if it's hungry)", watch: onBus("pet:fed") },
      },
      {
        tab: "pet",
        target: "pet-play",
        title: "Play and nap",
        body: "Play tosses a ball (it needs a little energy). Nap lets it sleep and recover; tap it to wake it.",
      },
      {
        tab: "pet",
        target: css('[aria-pressed][title^="Eyes"]'),
        title: "Eyes",
        body: "Its eyes follow your cursor. Switch that off here if you'd rather not.",
      },
      {
        tab: "pet",
        settings: "pet",
        title: "Customise it",
        body: "Settings → Pet: choose cat, dog, panda or orb, a colour, and accessories (a bow, scarf, glasses, party hat and crown unlock as it levels up). Rename it by clicking its name in the Pet room. The master switch turns the pet off everywhere.",
      },
    ],
  },
  {
    id: "roam",
    title: "Pet on your desktop",
    blurb: "Let your pet out, throw it around, tuck it away",
    group: "Pets",
    icon: MonitorUp,
    steps: [
      {
        tab: "pet",
        title: "Four ways out",
        body: (
          <>
            Drag the pet's head out of the closed pill · drag it from Home or the Pet tab · press <K>Ctrl+Alt+B</K> · or use the “Let … roam” button in the Pet tab.
          </>
        ),
      },
      {
        tab: "pet",
        title: "On the desktop",
        body: (
          <>
            <B>Click</B> to pet it · <B>double-click</B> for zoomies · <B>drag</B> to pick it up (its name tag shows while you carry it) and throw it (it bounces) · drop it near a screen edge and it tucks away; click the peeking pet to bring it back.
          </>
        ),
      },
      {
        tab: "pet",
        title: "Hover toolbar",
        body: "Hover it for Go home, Zoomies, a Treat, Hide at edge and Nap. It wanders, falls asleep when you're away, dances when music plays and reacts to your tasks.",
      },
      {
        tab: "pet",
        title: "Bring it home",
        body: (
          <>
            Drop it on the island (the pill shows “Drop to bring … home”) or press <K>Ctrl+Alt+B</K> again. It stays hidden from screen sharing by default (Settings → Privacy).
          </>
        ),
      },
    ],
  },
];


export const SETTINGS_LEVELS: Level[] = [
  {
    id: "set-general",
    title: "Settings: General",
    blurb: "Startup, hover, delays, fullscreen, display and sounds",
    group: "Settings",
    icon: Settings2,
    steps: [
      { settings: "general", target: row("Launch at startup"), title: "Launch at startup", body: "Starts My Island with Windows, so it's always there." },
      { settings: "general", target: row("Expand on hover"), title: "Expand on hover", body: "Open the island just by resting the cursor on the pill, no click needed. The ^ button on the pill still tucks it away." },
      { settings: "general", target: row("Auto-collapse delay"), title: "Auto-collapse", body: "How long it waits after your cursor leaves before closing: Fast, Normal or Relaxed. It never closes while you're typing." },
      { settings: "general", target: row("Hide during fullscreen"), title: "Fullscreen", body: "Slides away while a game or video is fullscreen and returns afterwards." },
      { settings: "general", target: row("Display"), title: "Display", body: "On a multi-monitor setup, choose which screen the island lives on." },
      { settings: "general", target: row("Sounds"), title: "Sounds", body: "The pops, chimes and pet sounds, all synthesised on the spot." },
      { settings: "general", target: row("Reduce motion"), title: "Reduce motion", body: "Calms the animations if you prefer a quieter island." },
    ],
  },
  {
    id: "set-folders",
    title: "Settings: Folders",
    blurb: "Create, reorder, edit and delete folders",
    group: "Settings",
    icon: FolderKanban,
    steps: [
      { settings: "workspaces", target: CONTENT, place: "inside", title: "Your folders", body: "Each folder scopes your Library, docs, task lists and Home counts. Drag the grip to reorder; the order matches Alt+1…9 and the folder menu." },
      { settings: "workspaces", target: text("New folder"), title: "New folder", body: "Name it, describe it, pick an icon and colour. You can also make one from the folder menu in the tab bar." },
      { settings: "workspaces", target: CONTENT, place: "inside", title: "Edit or delete", body: "Hover a folder for Edit and Delete. Deleting asks whether to move its contents to Personal or delete them (with Undo). Personal can't be deleted." },
    ],
  },
  {
    id: "set-appearance",
    title: "Settings: Appearance",
    blurb: "Shape, accent colour, album-art glow and the pill's contents",
    group: "Settings",
    icon: Palette,
    steps: [
      { settings: "appearance", target: row("Island shape"), title: "Notch or pill", body: "Notch hugs the top edge like a camera cutout; Pill floats just below it." },
      { settings: "appearance", target: row("Minimized"), title: "Minimized", body: "Keeps the island as a thin bar until you rest the cursor on it. Same as the − button." },
      {
        settings: "appearance",
        target: row("Accent color"),
        title: "Accent colour",
        body: "Tints buttons, rings and highlights across the island.",
        try: { hint: "Pick a colour", watch: onChange(useSettings, (s) => s.accent) },
      },
      { settings: "appearance", target: row("Match album art"), title: "Album-art glow", body: "While music plays, the pill and accent take on the album's colour." },
      { settings: "appearance", target: row("Glow moves with the music"), title: "Glow with the beat", body: "How much the glow under the notch swells on each beat. All the way left keeps it steady. Just below: whether the eyes and your pet dance along." },
      { settings: "appearance", target: row("Clock in collapsed island"), title: "Clock", body: "Show the time on the closed pill." },
      { settings: "appearance", target: row("Pet in collapsed island"), title: "Pet in the pill", body: "Show your pet's head on the closed pill. It can be dragged out onto the desktop." },
    ],
  },
  {
    id: "set-modules",
    title: "Settings: Modules",
    blurb: "Reorder tabs and switch off the parts you don't use",
    group: "Settings",
    icon: LayoutGrid,
    steps: [
      { settings: "modules", target: CONTENT, place: "inside", title: "Your tabs", body: "Each row is a tab. Drag the grip to reorder them; the order sets the tab numbers. Tabs that hold several parts (Plan, Focus, Activity) list them underneath." },
      { settings: "modules", target: CONTENT, place: "inside", title: "Switch parts off", body: "Tap a part (say Wellness or Teleprompter) to switch it off; a tab disappears when all its parts are off. Home widgets for switched-off parts hide too. Their data is kept." },
    ],
  },
  {
    id: "set-notifications",
    title: "Settings: Notifications",
    blurb: "Mirroring, history, agent sessions and connections",
    group: "Settings",
    icon: Bell,
    steps: [
      { settings: "notifications", target: row("Show app notifications"), title: "Mirror notifications", body: "Show Windows notifications in the pill and the Notifications tab." },
      { settings: "notifications", target: row("Clear notification history"), title: "History", body: "Notifications tidy themselves after 1 hour, 1 day, 1 week, or never." },
      { settings: "notifications", target: row("Clear finished agent sessions"), title: "Agent sessions", body: "How long finished coding-agent sessions stay in the list: 5 minutes, 15 minutes, an hour, or never." },
      { settings: "notifications", target: row("Windows notification access"), title: "Windows access", body: "Windows must grant access for mirroring. This shows the status and opens the right Windows page." },
      { settings: "notifications", target: text("Manage agents →"), title: "Agent connections", body: "A summary of which agents are connected, with a shortcut to the Agents tab." },
    ],
  },
  {
    id: "set-pet",
    title: "Settings: Pet",
    blurb: "Show or hide the pet and dress it up",
    group: "Settings",
    icon: PawPrint,
    steps: [
      { settings: "pet", target: CONTENT, place: "inside", title: "Master switch", body: "Turn the pet off completely: the pill, Home, the desktop and reminders. Your coding agents then show as simple badges instead." },
      { settings: "pet", target: CONTENT, place: "inside", title: "Look", body: "Choose Cat, Dog or Panda, a colour, and accessories: bow, scarf, glasses, party hat and crown unlock at levels 2, 3, 5, 7 and 10." },
      { settings: "pet", title: "Agent pets on their own", body: "With the pet off, a switch appears here to keep animal pets for your coding agents (in the notch and on the desktop) while your own pet stays hidden." },
    ],
  },
  {
    id: "set-privacy",
    title: "Settings: Privacy",
    blurb: "Screen-sharing, clipboard capture and local-only data",
    group: "Settings",
    icon: Eye,
    steps: [
      { settings: "privacy", target: row("Hide pet from screen sharing"), title: "Pet", body: "Your pet is invisible in screen shares and recordings by default." },
      { settings: "privacy", target: row("Hide island from screen sharing"), title: "The island", body: "Hide the whole island from shares too. (The teleprompter always hides itself while it reads.)" },
      { settings: "privacy", target: row("Capture clipboard history"), title: "Clipboard history", body: "Saves what you copy so you can find it in Library. Turn it off any time; choose how many items to keep (50, 200 or 1000)." },
      { settings: "privacy", target: row("Link previews"), title: "Link previews", body: "Fetches a link's title and picture when you save it. Off means no web requests for links." },
      { settings: "privacy", target: row("Clear clipboard history"), title: "Clear it", body: "Wipes the clipboard history in one click." },
      { settings: "privacy", target: CONTENT, place: "inside", title: "Everything is local", body: "Your data stays on this PC. The only network use is link previews and the agent hooks talking to this machine." },
    ],
  },
  {
    id: "set-about",
    title: "Settings: Shortcuts & About",
    blurb: "The shortcut list, version and feedback",
    group: "Settings",
    icon: Keyboard,
    steps: [
      { settings: "shortcuts", target: CONTENT, place: "inside", title: "Shortcuts", body: "Every hotkey in one list. Press ? anywhere in the island for the same list as an overlay." },
      { settings: "about", target: CONTENT, place: "inside", title: "About", body: "The version, and on test builds the days left plus a Send feedback button. Tip: right-click the tray icon → Re-center island if it ever wanders off." },
    ],
  },
];

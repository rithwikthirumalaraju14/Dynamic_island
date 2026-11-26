# Architecture

How My Island is put together: the two processes, the windows, how data moves between Rust and React, and where things are stored.

- [1. The big picture](#1-the-big-picture)
- [2. Windows and processes](#2-windows-and-processes)
- [3. Backend (Rust, `src-tauri/`)](#3-backend-rust-src-tauri)
- [4. Frontend (React, `src/`)](#4-frontend-react-src)
- [5. Talking between the two](#5-talking-between-the-two)
- [6. Click-through and hover](#6-click-through-and-hover)
- [7. The agent endpoint (Claude Code hooks)](#7-the-agent-endpoint-claude-code-hooks)
- [8. Persistence and data locations](#8-persistence-and-data-locations)
- [9. Test-build enforcement (`beta.rs`)](#9-test-build-enforcement-betars)
- [10. Performance rules](#10-performance-rules)
- [11. Adding a new module](#11-adding-a-new-module)

---

## 1. The big picture

```
┌────────────────────────── Windows 10/11 ──────────────────────────┐
│                                                                    │
│  ┌───────────── Rust process (src-tauri) ─────────────┐            │
│  │  Tauri runtime · tray · global shortcuts           │            │
│  │  Native Windows APIs (GSMTC, volume, battery,      │            │
│  │  notifications, OLE drop target, window placement) │            │
│  │  Agent HTTP endpoint 127.0.0.1:47823               │            │
│  │  Store (island.json) · beta enforcement            │            │
│  └───────▲─────────────────────────▲──────────────────┘            │
│          │ invoke() / events        │ invoke() / events             │
│  ┌───────┴──────── WebView2 ──────┴───────┐  ┌── WebView2 ──┐      │
│  │ "main" window: the island (React)       │  │ "buddy" win  │      │
│  │ full-width, transparent, click-through  │  │ desktop pet  │      │
│  └─────────────────────────────────────────┘  └──────────────┘      │
└────────────────────────────────────────────────────────────────────┘
```

The app is one Rust process that hosts two small WebView2 windows, plus native Windows work that happens in Rust. The React code never touches Windows APIs directly; it asks Rust through typed commands and listens for events.

## 2. Windows and processes

| Window | Label | What it is | Created at |
|---|---|---|---|
| The island | `main` | Full-width, transparent, always-on-top strip at the top-centre of the primary monitor. Everything that expands lives here. | Startup (`tauri.conf.json`) |
| The desktop pet | `buddy` | A small transparent window the pet uses when it is "out" on your desktop. | On demand (`buddy_prepare` / `buddy_open`) |

Design decisions that matter:

- **The island window never resizes.** It is created at its largest size and only its content animates. Resizing a WebView2 window on every expand causes visible flicker, so `AppState.compact` defaults to `false`.
- **Windows are never hidden.** Tauri tracks visibility, and hiding and re-showing a window from Rust caused the pet to disappear for good in early builds. The buddy is instead *parked* off-screen at `(-32000, -32000)` and destroyed after 120 seconds parked. Minimizing the island is done in React (a slim bar), not with `hide()`.
- **Screen-share privacy** uses `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)` on each window (`window.rs`, `set_capture_privacy`), so the island and/or pet can be hidden from Teams, Zoom or OBS captures without being hidden from you.

## 3. Backend (Rust, `src-tauri/`)

`src-tauri/src/` contains these modules. What each one owns:

| Module | Responsibility `set_wide` stretches the window across the monitor while a big screenshot or clipboard line is down. |
|---|---|
| `main.rs` | Entry point; calls `lib::run()`. |
| `lib.rs` | Builds the Tauri app: plugins (single-instance, store, dialog, opener, clipboard, autostart, global-shortcut), tray menu, global shortcuts, startup hooks, and the full `invoke_handler` list. **Start here to find any command.** |
| `state.rs` | `AppState`: hit-test targets, compact flag, buddy flags and launch data, notification and capture-privacy flags. Shared behind a lock, used by all modules. |
| `window.rs` | Placing and sizing the island, `set_visible` (without hiding), `set_capture_privacy`, `idle_seconds` (from `GetLastInputInfo`). |
| `hit.rs` | Click-through. A poll loop checks the cursor against each window's interactive rectangles and toggles `set_ignore_cursor_events`. Emits `island://hover` and `buddy://hover`, and streams `buddy://cursor` when the pet's eyes follow the cursor. |
| `drop.rs` | A native OLE `IDropTarget` on the island. Accepts files, links and text dragged from other apps. Needed because WebView2's own drop handling doesn't deliver file paths. |
| `files.rs` | File-system helpers for the stash (stores paths, never copies files). |
| `media.rs` | Now-playing via the Windows media session (GSMTC): track, artwork, transport controls. |
| `audio.rs` | System volume (`IAudioEndpointVolume`) for the scroll-to-change-volume gesture. |
| `stats.rs` | CPU, memory, battery, network and disk polling, pushed to the frontend. |
| `clipboard.rs` | Clipboard watcher for the stash history. Skips items marked as secrets by password managers. |
| `links.rs` | Link previews (title, description, image, favicon). The only deliberate outbound network request in the app. |
| `notifications.rs` | Mirrors Windows notifications via `UserNotificationListener`. |
| `calls.rs` | "On a call" detection from the CapabilityAccessManager registry (which apps are using mic/camera). |
| `fullscreen.rs` | Detects a fullscreen foreground app or game (checked every 900 ms) so the island can step aside. |
| `buddy.rs` | The desktop-pet window: open, park, move, drag, and the `Dropped` event that tells the island whether the pet was dropped on it. |
| `agents.rs` | The HTTP endpoint (`/notify`, `/ask`). Normalizes every agent's hook payload into one shape: event names, session ids, tool names, `+N −M` line counts, git branch, the last reply. Lenient JSON parsing so Windows paths from Git Bash survive. |
| `hook.rs` | Hook mode: `my-island.exe --hook <agent> --event <name>`. Agents' hooks run this instead of `curl` (which breaks in PowerShell). It forwards the event, prints the reply each agent expects, and for approvals waits for your answer. Runs before Tauri starts. |
| `asks.rs` | Approvals and questions from the notch. Holds a blocking hook's request open (up to 110 s) until you click, then replies; no click, the island quitting, or the hook going away all mean *no answer*. |
| `connectors.rs` | One-click Connect / Disconnect for each agent: knows its hook file, merges our entries without touching the user's, backs files up, and writes the space-free hook launcher (`%LOCALAPPDATA%\MyIsland\bin\my-island-hook.cmd`). |
| `agentdock.rs` | The agent dock window: agents' pets above the taskbar. |
| `winsrc.rs` | Finds the window an agent is running in (via TCP table, Toolhelp and `EnumWindows`), and focuses it when you click "Answer in…". |
| `workshop.rs` | The Workshop engine: probing files (kind, PDF page count, locked or not), shrinking and converting pictures (`image`, WIC for HEIC/AVIF), PDFs with `lopdf` (shrink, merge, split, pictures → PDF), PDF pages and OCR through Windows (`Windows.Data.Pdf`, `Windows.Media.Ocr`), video shrink / sound only (`MediaTranscoder`), QR codes, Undo (Recycle Bin), File Explorer's right-click entry, and `--workshop <file>` hand-over. Jobs run off the UI thread and report `workshop://progress`. |
| `pdftools.rs` | The iLovePDF-style desk: rotate, remove / extract / reorder pages, page numbers and watermarks (drawn with Helvetica on each page), password protect (AES-256) and unlock, text extraction, and the borrowed engines: Office automation through PowerShell (closing only the Office process it started if it hangs), LibreOffice as a fallback, and Edge headless for web → PDF. |
| `phone.rs` | Phone ⇄ PC: a `tiny_http` server that runs only while the Phone tool is open. Secret code in the path, key in the link's `#`, everything sealed with XSalsa20-Poly1305 in 1 MB pieces (the phone page uses TweetNaCl, `assets/tweetnacl-fast.min.js`), "Allow this phone?" before anything is shared, uploads written straight to disk. Transfers report `phone://progress` (bytes, both ways) about five times a second; the phone page can say goodbye (`POST bye`), and a download the phone abandons comes back as a `cancelled` event. Text: `phone_texts` sets what the phone lists (inside the sealed `list` reply), and the phone's sealed `POST text` arrives as a `text` event that the PC copies to the clipboard. |
| `picker.rs` | The colour picker: captures the monitor under the cursor and opens the `#picker` window over it. |
| `awake.rs` | Keep awake: one long-lived thread holding `SetThreadExecutionState`. |
| `keys.rs` | Caps / Num / Scroll Lock: polls their toggle state and emits `keys://locks`. |
| `textdrag.rs` | Dragging text out of the island (an OLE drag offering copy or move; true only when an app took it). |
| `beta.rs` | Test-build expiry, the registry clock guard, the remote off-switch, and the `beta_info` command. See [section 9](#9-test-build-enforcement-betars). |

### Global shortcuts (registered in `lib.rs`)

All use `Ctrl+Alt`: `Space` (toggle island), `V` (clipboard line), `H` (screenshot line), `K` (pick a colour), `T` (quick-add task), `P` (play/pause), `B` (pet roams), `M` (minimize/restore), `R` (teleprompter).

### Window placement and the side deck (`window.rs`)

`reposition` places the island at the top centre or, for the side deck, against the left or right edge. On the side the window stays fully on screen and the tab slides inside it (`side_shift`, emitted as `island://side-shift`), so an open panel is never cut off. Dragging the tab (`side_drag_start`) moves the window from a background thread with `SetWindowPos` about 140 times a second, starting from the grab point the page sends, and snaps to the nearer edge on release (same side: a glide; other side: the page fades out and slides in).

## 4. Frontend (React, `src/`)

| Folder | Responsibility |
|---|---|
| `App.tsx`, `main.tsx` | Root. Loads persisted state, starts background sweepers and the Rust event listeners. |
| `island/` | The shell: `Island.tsx` (expand, collapse, hover, minimize, keyboard, drop handling, side deck), `Collapsed.tsx` (the pill with its activity, and `SideContent` for the side tab), `Expanded.tsx` (the tab bar and the content area), `WorkshopFan.tsx` (the drag fan), `Clothesline.tsx` and `ClipLine.tsx` (the screenshot and clipboard lines, with a shared `geometry`), `QuickBar.tsx` (the hover buttons; `QUICK` lists them), `LivingEyes.tsx` (the eyes; `lookAt` points them at something). |
| `modules/` | One folder per island tab: `home`, `media`, `todos`, `calendar`, `stash`, `workshop` (the Tools tab: `FilesTool` (the tray, action cards, live job and result cards), `PhoneTool`, `ColorTool`, and `AskCard` for jobs that need pages, a password or watermark text), `timer`, `stats`, `alerts` (notifications and agent sessions), `learn` (the tutorial hub), `wellness`, `pet`, `settings`. Each exports an `IslandModule` object. `registry.ts` lists them. |
| `pet/` | `PetSvg.tsx` draws the pet procedurally in SVG (poses: idle, happy, proud, held, sleeping, and so on). All species share the body and poses; each has its own head, ears, tail and markings. `species.ts` lists the species (name, icon, voice, foods). `Pet.tsx` runs its animations and particles. To add a species: add it to `PetKind` (`state/settings.ts`), `SPECIES` (`pet/species.ts`) and `PALETTES` (`state/pet.ts`), then draw its parts in `PetSvg.tsx` and add any new food to `FoodDish`. |
| `buddy/` | `BuddyApp.tsx`, the React app for the desktop-pet window. |
| `tour/` | The tutorial. `levels/*.tsx` hold the content (each level is a list of steps with a title, text, an optional spotlight `target`, an optional "your turn" `try` watcher and optional `setup`). `find.ts` resolves a target (data-tour id, `css:` selector, or `text:` label). `watch.ts` has the "did the user do it" helpers. `engine.ts` runs a level (opens the tab, holds the island open, tracks progress) and `TourOverlay.tsx` draws the dim, spotlight and coach card inside the expanded island. To add a step, append to the right level; to add a level, add it to `LEVELS` in `levels.tsx`. In dev, the Learn tab has a "check every target" button that visits every step and lists targets it can't find. |
| `state/` | Zustand stores, one per feature (`settings`, `stash`, `todos`, `calendar` (events, repeat expansion, reminder loop every 15 s), `agents`, `alerts`, `wellness`, `pet`, `timer`, `workspaces`, `island`, `live`, `workshop` (fan, jobs, preferences), `clothesline` and `clipline`, `colors`, `phone`, `awake`, `locks`, …). Each uses the `persist()` helper. |
| `ui/` | Shared pieces: `primitives.tsx` (`Button`, `Toggle`, `Popover`, `Menu`, `HScroll`, springs), `icons.tsx` (the icon set; no emoji), `workspaces.tsx` (the folder switcher), `Logo.tsx`, `ErrorBoundary.tsx`. |
| `lib/` | Framework-free helpers: `bridge.ts` (typed wrappers around `invoke` and `listen`), `persist.ts`, `quickAdd.ts` (natural-language task parser), `markdown.tsx`, `sound.ts`, `docTemplates.ts`, `bus.ts`. |
| `styles.css` | Design tokens and global rules (`.scroll`, `.fade-y`, `.tabular`). |

### The activity system

Each module's `useActivity` returns `{priority, left, center, right, width, opens, onClick}`. The collapsed pill shows the highest-priority activity: a running timer, a live agent, a media track, a wellness reminder, and so on. This is how the pill can show "Editing Island.tsx · 2:14" without the module knowing about the pill.

### Vite

`vite.config.ts` includes a small plugin that forces a full page reload on changes instead of hot module replacement. Partial HMR updates left the island blank in development, so this is deliberate.

## 5. Talking between the two

- **React → Rust:** `invoke("command_name", args)`. Commands are registered in `lib.rs` and wrapped in `src/lib/bridge.ts` so the rest of the frontend is typed.
- **Rust → React:** `app.emit("event://name", payload)`, received with `listen()`. Examples: `island://hover`, `buddy://cursor`, `buddy://hover`, the stats stream, media changes, notification and agent events.
- **Windows → Rust:** native callbacks (drop target, GSMTC change events) and polling loops, each documented at the top of its module.

## 6. Click-through and hover

The island window covers the top of the screen but almost all of it is transparent. Windows would normally send every click in that area to the island, which would block whatever is under it.

`hit.rs` solves this. The frontend reports the rectangles that are actually visible and interactive (pill, expanded panel, buttons). A poll loop reads the cursor position and sets `set_ignore_cursor_events(true)` when the cursor is outside those rectangles, so clicks pass through to the app underneath. The same rectangles drive `island://hover`, which is how hovering the pill expands it.

The pet window has its own rectangles and its own `buddy://hover` event. The two are kept separate on purpose: an early version let a hover over the pet expand the island.

## 7. The agent endpoint (coding agents)

`agents.rs` runs a tiny HTTP server on `127.0.0.1:47823`. Localhost only; nothing outside your machine can reach it.

**Connecting** (Settings or Alerts → "Connect Claude Code") writes six hooks into `~/.claude/settings.json` and keeps a backup of the previous file:

| Claude Code event | What the island shows |
|---|---|
| `UserPromptSubmit` | Session starts; your prompt is recorded. |
| `PreToolUse` | "Editing Island.tsx", "Running a command…" and so on. |
| `Notification` | "Needs your input". Clicking jumps to the source window. |
| `Stop` | Finished; the summary is built from the steps. |
| `SubagentStop` | Adds an entry to the session's steps. |
| `SessionEnd` | Closes the session (after the retention you choose). |

Each hook runs `curl -s -m 1 -X POST http://127.0.0.1:47823/notify … || exit 0`. The `|| exit 0` means that if My Island isn't running, Claude Code is unaffected.

Any other tool can post to the same endpoint, which is how the "any agent, not only Claude Code" support works:

```sh
curl -s -X POST http://127.0.0.1:47823/notify -d '{"source":"My agent","kind":"done","title":"Done","message":"Tests pass"}'
```

Background-task messages that Claude Code sends to itself (`<task-notification>…`) are recognised and treated as continuations, not as new prompts.

### Other agents

Connect them from the Agents tab. Each runs the hook launcher (`my-island-hook.cmd`, in a folder with no spaces because some agents can't run a quoted path):

| Agent | Config we edit | Notes |
|---|---|---|
| Codex | `~/.codex/hooks.json` | Codex asks you to trust new hooks once (`/hooks`). |
| Copilot CLI | `~/.copilot/hooks/my-island.json` (our own file) | |
| Cursor | `~/.cursor/hooks.json` | Only post-step events: its pre-step hooks gate the action. |
| Gemini CLI | `~/.gemini/settings.json` | |
| Antigravity | `~/.gemini/config/hooks.json` (hook set `my-island`) | Runs hooks with `cmd /c`. Its payloads don't name the tool, so hook mode reads the newest steps from the transcript it points to. |
| Windsurf | `~/.codeium/windsurf/hooks.json` | |
| ZCode | `~/.zcode/cli/config.json` (`hooks.enabled`, `hooks.events`) | Has no "needs your input" or "session ended" event. |
| OpenCode | `~/.config/opencode/plugins/my-island.js` (a plugin) | Takes effect when OpenCode restarts. |

### Answering from the notch

For Claude Code, Codex and ZCode, the `PermissionRequest` hook is *blocking*. Hook mode POSTs it to `/ask`. The island shows an approval card (or a question with its options) and holds the connection until you click. The hook then prints the agent's decision JSON. "Always allow" saves the rule the agent itself suggested (Claude Code only). Answers to `AskUserQuestion` go back as the tool's input.

Safety rules:

- Allow is only sent for an explicit click on that exact request.
- No click within 110 s, the island not running, or the hook being killed (you answered in the terminal) all mean *no output*, and the agent shows its normal prompt.
- Agents whose hooks fire before every tool (Cursor, Copilot CLI) or that ignore an outside "allow" (Antigravity) stay observe-only.

## 8. Persistence and data locations

| What | Where |
|---|---|
| All app data (stash, to-dos, folders, settings, pet, wellness, agent sessions, alerts) | `island.json` in the app-data folder, via `tauri-plugin-store`. Usually `%APPDATA%\dev.myisland.app\`. |
| Claude Code hooks | `%USERPROFILE%\.claude\settings.json` (plus a backup) |
| Test-build clock guard | Registry: `HKCU\Software\MyIsland\Beta`, value `LastSeen` |
| Installed program | `%LOCALAPPDATA%\Programs\My Island\` (per-user NSIS install, no admin rights needed) |

Each store in `src/state/` is a Zustand store wrapped in `persist()` (`src/lib/persist.ts`). The stored data has a version number, and migrations run when it changes. For example, settings went through three versions as the Home layout and retention options were added. A migration must never drop data a user has; if you add a field, give it a default and bump the version with a migration.

Nothing is sent anywhere except link previews (which you can turn off under Settings → Privacy).

## 9. Test-build enforcement (`beta.rs`)

Compiled into the binary by the build script via three environment variables read with `option_env!`:

| Variable | Meaning |
|---|---|
| `MY_ISLAND_BETA_EXPIRES` | `YYYY-MM-DD`. The build stops working at the **end** of that day (UTC). Absent = permanent. |
| `MY_ISLAND_BETA_URL` | Raw URL of a JSON file (a public GitHub Gist, see BUILDING-AND-SHARING.md). Absent = no remote off-switch. |
| `MY_ISLAND_FEEDBACK_URL` | Where Settings → About → "Send feedback" goes. |

At startup, and then every six hours while the app runs:

1. **Date check.** If the current time is past the expiry, a message box says the test has ended and the app exits.
2. **Clock guard.** The newest time seen is saved in the registry (`LastSeen`). If the clock is now more than a day *behind* that, the app refuses to run. Rolling the clock back doesn't revive an expired build.
3. **Off-switch.** If `MY_ISLAND_BETA_URL` is set, the app fetches it. If it says `"enabled": false`, the app shows its `message` and exits. If the fetch fails (offline, repo private, timeout), the date check still applies and the app keeps running.

**Be honest about the limit:** this is a courtesy mechanism for friends, not copy protection. Someone determined can delete the `LastSeen` registry value and set the clock back. Don't rely on it for anything you'd be upset to see leaked.

## 10. Performance rules

These are project rules, not suggestions. Each exists because of a measured problem.

- **No `scale` animations on content.** Scaling re-rasterises the text on the last frame, which looks like a flicker when expanding or collapsing. Use opacity, translate and colour only.
- **Constant shadows.** Animating `box-shadow` or `filter: blur` costs a lot of GPU and CPU on a transparent window.
- **The window never resizes** (section 2).
- **Pollers are cheap and bounded.** Fullscreen check every 900 ms; stats and media only while needed.
- **Idle CPU target:** about 2–5%. Memory is mostly WebView2 (around 300 MB in development); the Rust process is around 27 MB.
- **Release profile** uses thin LTO. **Dev profile** uses line-table-only debug info and `rust-lld`, so rebuilds are quick.
- `tauri.conf.json` passes WebView2 flags (`--max-old-space-size=96`, `--renderer-process-limit=1`, and switches that turn off background networking, sync and extensions) to keep memory down and avoid background network calls.

## 11. Adding a new module

1. Create `src/modules/<name>/index.tsx` and export an `IslandModule` (`id`, `title`, `icon`, `size`, `View`, `description`, and optionally `useActivity`).
2. Register it in `src/modules/registry.ts`.
3. If it has persisted data, add a store in `src/state/<name>.ts` using `persist()`, with a version and a migration.
4. If it needs Windows data, add a module in `src-tauri/src/`, register its commands in `lib.rs`'s `invoke_handler`, and add typed wrappers in `src/lib/bridge.ts`.
5. If it should be selectable on Home, add an entry to `WIDGETS` in `src/modules/home/index.tsx` and to `HomeWidgetId` in `src/state/settings.ts`.
6. Run `npm run typecheck`, then `npm run tauri dev` and test with the Home layout on and off.


## Added in 0.9.2

| Where | What |
| --- | --- |
| `src/ui/SubTabs.tsx` | The one switcher for a tab's parts (Plan, Library, Focus, Activity, and Tools' Files / Phone / Colours). |
| `src/island/PanelFace.tsx` | The face in the header: eyes (or the pet's head) with an expression per tab; it looks at the hovered tab or button. New eye moods live in `LivingEyes.tsx` (`love`, `wink`, `curious`, `read`, `think`, `vibe`). |
| `src/island/rope.ts` | Spring physics for the hanging lines: the cord (Catmull-Rom through the pegs) dips under each item's weight, bounces, and items swing when the cursor brushes past. Writes to the DOM in one rAF loop. |
| `src/state/shortcuts.ts` + `set_line_shortcuts` (lib.rs) | The lines' changeable shortcuts (default Ctrl+Alt+H / V / L), registered apart from the fixed ones. |
| `window::set_wide` | Stretches the window across the monitor while a big line is down. |
| `modules/groups.ts` `landing` | A tab can always open on one part: Library (the `stash` group) opens on Clipboard. Tab clicks call `setActive(id, null, true)` because Library's tab and its Saved part share the id `stash`. |
| Settings | `SearchQuery` context: `Row` hides itself when it doesn't match; `Heading` splits long sections; sections carry a `group` for the sidebar. |
| `media.rs` | Play / pause / next / previous fall back to the keyboard's media keys when Windows' media session is missing or refuses. |
| `picker.rs` | The picker takes the foreground properly (so Esc works); the page has a Cancel button and gives up after a minute idle. |

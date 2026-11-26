# My Island

A Dynamic Island for Windows — a small pill that lives at the top of your screen, expands into now-playing controls, a to-do list, a file/link/clipboard stash, a focus timer and live system stats, and comes with a cat, dog or panda you can pet, feed, and let loose on your desktop.

Built fresh with **Tauri 2 + Rust** and **React + TypeScript**, inspired by [notchidex.dev](https://notchidex.dev), [dynamic-island-for-windows](https://github.com/rajsriv/dynamic-island-for-windows) and [L4-Windows-NotchBar](https://github.com/Linux5Real/L4-Windows-NotchBar) — no code shared with any of them.

![platform](https://img.shields.io/badge/platform-Windows-0078D6) ![stack](https://img.shields.io/badge/stack-Tauri%202%20%2B%20React-24C8DB)

## Features

- **Island shell** — a pill or notch at the top-center of your screen that peeks on hover and expands on click, with spring animations, drag-and-drop, and per-monitor placement.
- **Now Playing** — reads any app that reports to the Windows media session (Spotify, browsers, VLC, Apple Music…): artwork, transport controls, seek bar, and scroll-to-change volume.
- **To-do** — multiple lists, priorities, due dates, subtasks, and a natural-language quick-add ("Pay rent tomorrow 9am !high #bills").
- **Calendar** — a month view and day agenda with events, reminders (on time, 5 min to 1 h before), repeats (daily, weekdays, weekly, monthly), meeting links with a **Join** button, and your to-dos on their due day. Due reminders show in the pill with **Later** (snooze 5 min) and **OK**; an event starting within 15 minutes shows a countdown.
- **Library** — a shelf for files (only the path is stored, never a copy), links (with fetched previews), clipboard history (auto-captured, secrets excluded; click to copy or drag a clip or link straight into any app), and rich docs with Markdown, checklists and templates.
- **Folders** — group stash items, docs, task lists and tasks into folders (e.g. "Personal", "Work", "Thesis") with subfolders, a breadcrumb, and Alt+1…9 shortcuts.
- **Organised into a few tabs** — Home · Plan (Agenda, Tasks, Calendar) · Library (Saved, Clipboard, Docs; it opens on Clipboard) · Tools (Files, Phone, and Colours if you turn it on) · Focus (Timer, Teleprompter, Wellness) · Activity (Agents, Notifications) · Pet, plus a Music tab that appears while something plays. System and Bluetooth open from their cards on Home. Every view opens at the same size.
- **Settings, tidied** — a search box finds any setting by what it's called or does; the sidebar is grouped (The notch · Features · Your setup), Workshop is split into Hanging lines and Tools, and long sections have small headings. Every tab's parts use the same switcher at the top.
- **A face that keeps you company** — in the open island's header, the eyes (or your pet) make a face for each tab, look at what you point at, and keep glancing at Activity when something's waiting for you.
- **Quick bar** — rest the cursor on the closed notch and round buttons pour out under it. By default: screenshots line, clipboard line, mute mic, Now playing (a little player card with artwork, the song and previous / play / next), colour picker, focus timer, keep awake. Also available: take a snip, mute sound, join the next meeting, new note, new task, phone, Tools, show desktop, lock PC, emoji, calculator. The eyes watch the button you're on. Choose and order them in Settings → General.
- **The Workshop (Tools)** — drag files onto the notch and it fans out into what fits them, with the pet doing the job; or drop them on Tools → Files (or right-click a file in File Explorer → "Open in My Island Workshop"). There they sit in a tray as thumbnails you can take out one by one, with what can be done to them as cards underneath (mixed pictures and PDFs: pick which kind to work on). Every job shows live progress in the panel and on the notch if you close it, then a result with before/after sizes, Show, Open and Undo (Recycle Bin), and a message if you're on another tab. Everything runs on your PC; nothing is uploaded.
  - **Pictures:** shrink (Balanced / Smallest / Best / under 1 MB or 500 KB), convert JPG · PNG · WEBP (iPhone HEIC too), put into one PDF, copy the text in them (Windows' OCR), read QR codes.
  - **PDFs (iLovePDF-style):** compress, merge, split, rotate, remove / extract / reorder pages, page numbers, watermark, password protect (AES-256) and unlock, PDF → Word, PDF → JPG / PNG, copy the text (scans too).
  - **Office & web:** Word, Excel, PowerPoint → PDF (using the Office or LibreOffice on the PC), web page or .html → PDF (printed by Edge); paste a link in Tools to save any page as a PDF.
  - **Videos:** shrink to 720p / 1080p / 480p (same shape, Windows' own encoder) or keep just the sound.
  - **Phone ⇄ PC:** a QR code your phone scans to download files from the PC and send photos and files back, over your Wi-Fi only, end-to-end encrypted, with "Allow this phone?" on the PC. Each file shows live progress on the phone, on the notch and in the Phone tool; the phone has a Disconnect button and notices when the PC stops sharing. Text goes both ways over the same encrypted link: type a message, link or password on the PC and the phone shows it with a Copy button; text typed on the phone lands on the PC's clipboard.
  - **Colours (extra):** pick any pixel on screen with a magnifier (Ctrl+Alt+K, or Colour on the quick bar), HEX / RGB / HSL. The Colours tab with history and shades shows in Tools if you turn it on in Settings → Tools.
- **Clothesline** — screenshots pop up big under the notch and glide onto a cotton line, held by wooden clothes pegs (3–8 at once, scroll for older ones). Drag one into any app, copy its text, shrink or open it. Ctrl+Alt+H shows the line any time. Turn on **Big lines** (Settings → Hanging lines) and both lines stretch across the whole width of the screen with bigger pictures and notes, up to 16 at once.
- **Clipboard line** — what you copy (text, links, colours) hangs as paper notes, link cards and paint swatches on its own line (Ctrl+Alt+V), under the screenshot line when both are out. Click to copy again, drag into any app (in VS Code-based apps hold Shift while dropping; a refused drop puts the text on the clipboard instead).
- **The lines feel real** — the cord dips under heavier pictures, bounces when a new one is pegged on, and the pictures and notes swing when your cursor brushes past (a faint breeze otherwise; none with Reduce motion). Shortcuts for the screenshot line, the copied line and both (Ctrl+Alt+H / V / L) can be changed in Settings → Hanging lines.
- **Living notch** — two eyes in the middle of the closed notch that follow your cursor, blink, smile when you hover, bob to music, widen at news, focus while the Workshop works and doze off when you step away. On/off, follow, colour in Settings → Appearance.
- **Side deck** — put the island on the left or right edge instead of the top (Settings → Appearance → Where); drag the tab anywhere along the edge or across to the other side, and it remembers the spot.
- **Keep awake** — stop Windows sleeping (and the screen dimming, if you like) for 30 min to 4 h or until you turn it off, stopping by itself on low battery; a coffee cup on the notch while it's on.
- **Caps Lock, Num Lock & Scroll Lock** — a small key with its light on the notch when you switch one, and an "A" next to the clock while Caps Lock is on.
- **Swipe through live cards** — with several things live (agents, music, a timer, a reminder), swipe sideways on the closed pill (or Shift+scroll) to flip through them; dots show where you are.
- **Bluetooth battery** — connected devices and their battery (from Windows), a Home widget, and a heads-up when one runs low.
- **Volume pop-up** — changing the volume with your keys shows the level on the island.
- **Interactive tutorial (Learn, from the ? help)** — 28 short, hands-on levels covering every tab, button, gesture, shortcut and settings page. A spotlight points at each control, "your turn" steps wait until you actually do the thing, and progress is saved so you can resume or replay any level.
- **Customizable Home** — clock, pet and the widgets you pick (music, up next from your calendar, today's tasks, focus, system, water, next break, teleprompter, agents, recent stash), drag to reorder. A widget hides itself when its tab is turned off in Modules.
- **Coding agents** — live progress from Claude Code, Codex, Copilot CLI, Cursor, Gemini CLI, Antigravity, Windsurf, ZCode and OpenCode, each with its own pet. One-click connect; any other tool can post to a local endpoint.
  - **Answer from the notch:** approve or deny permission prompts and answer questions without switching windows (Claude Code, Codex, ZCode).
  - **Detailed sessions:** step timeline with `+12 −3` edit counts, git branch, the agent's last reply, helper sub-agents, a "Needs me" filter and today's history.
  - **Stacked sessions:** scroll or swipe the pill to step through agents.
  - **Pets on the desktop:** agents' pets can stand above the taskbar with speech bubbles; one that needs you hops.
- **Notifications & calls** — mirrors Windows notifications (Teams, Outlook, Slack…) and shows an "On a call" indicator while a meeting app uses your mic/camera.
- **Wellness** — water tracker plus gentle stretch and 20-20-20 eye reminders, delivered by the cat.
- **Focus timer** — pomodoro-style sessions with a weekly chart.
- **System stats** — live CPU, memory, battery, network and disk, with sparkline history.
- **A pet** — a procedurally drawn cat, dog, panda or orb (no image assets, with soft shading; it wears headphones while music plays), each in several colourways and with its own foods and voice (a meow, a "wuf-wuf", a little bleat), that reacts to what you do, levels up, and can be let out to roam, nap, and be dragged around your actual desktop. Each has a home on Home and in the Pet room (a kennel, a cat tree, a bamboo grove, a glass dome) where it curls up to nap.
- Runs quietly: click-through everywhere except the island itself, auto-hides in fullscreen apps/games, no network calls except the ones you trigger (link previews), no accounts, no analytics.

## Tech stack

| Layer | Choice |
|---|---|
| Shell | [Tauri 2](https://tauri.app) (Rust) |
| UI | React 19 + TypeScript, Vite, Tailwind CSS 4 |
| Animation | [Motion](https://motion.dev) |
| State | Zustand, persisted through a versioned `persist()` helper (`tauri-plugin-store`) |
| Windows integration | `windows-rs` (media session, volume, battery, fullscreen detection, notifications, native OLE drag & drop) |

## Documentation

- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — how the Rust backend and React frontend fit together: the two windows, click-through hit testing, the agent endpoint, where data is stored, performance rules, and how to add a module.
- **[docs/BUILDING-AND-SHARING.md](docs/BUILDING-AND-SHARING.md)** — building installers, the difference between test and permanent builds, the bundles, changing or ending a test period, instructions for testers, and troubleshooting.

## Getting started

### Prerequisites

- Windows 10 2004+ or Windows 11
- [Node.js](https://nodejs.org) 20+
- [Rust](https://rustup.rs) (stable, MSVC toolchain)
- [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with the "Desktop development with C++" workload
- WebView2 Runtime (preinstalled on most Windows 10/11 machines)

### Run in development

```sh
npm install
npm run tauri dev
```

The first build compiles the Rust dependencies and takes several minutes. Later frontend changes reload instantly, and Rust-only changes rebuild quickly thanks to the dev profile and linker settings in `src-tauri/`.

### Build a release binary

```sh
npm run tauri build
```

Produces both installer formats under `src-tauri/target/release/bundle/`: `nsis\` (the setup `.exe`) and `msi\`.

## Sharing with friends (test builds)

Use the build script rather than `npm run tauri build`. It produces a single setup `.exe` with the right expiry baked in:

```powershell
.\scripts\build-beta.ps1                          # test build, expires in 21 days
.\scripts\build-beta.ps1 -Expires 2026-12-01      # test build, explicit end date
.\scripts\build-beta.ps1 -NoExpiry                # permanent build
```

| You want… | You get |
|---|---|
| A test that **stops working** after a date | `My-Island-Test-until-2026-12-01.exe` |
| A **permanent** copy | `My-Island-Setup.exe` |

Test builds:

- After the date, the app shows *"This test build has ended"* and quits. Reinstalling doesn't help (the date is inside the installer), and setting the PC clock back is detected.
- **End it early for everyone:** set `"enabled": false` in the [kill-switch Gist](https://gist.github.com/Kousal29/11296ab204396bf5d235fae625748a30). Testers need to be online for this; the date always applies.
- Settings → About shows days left and a **Send feedback** button (opens a GitHub issue; change with `-FeedbackUrl`).

The installer isn't code-signed, so Windows SmartScreen will warn. Testers click **More info → Run anyway**. Share the `.exe` via Google Drive, WeTransfer, a GitHub Release, etc. The full guide, including how to extend or shorten a period after sending, is in [docs/BUILDING-AND-SHARING.md](docs/BUILDING-AND-SHARING.md).

## Project layout

```
src/                  React frontend
  island/             The island shell: collapse/expand, hover, minimize, drag & drop
  modules/            One folder per island tab: home, media, todos, stash, timer,
                      stats, alerts, wellness, pet, settings
  pet/                Procedural SVG pet and its on-island component
  buddy/              The desktop pet window (a separate window from the island)
  state/              Zustand stores, one per feature, persisted via persist()
  lib/                Framework-free helpers: Rust bridge, persistence, quick-add parser
  ui/                 Shared UI primitives, icons, folder switcher, logo

src-tauri/src/        Rust backend (one module per concern; see docs/ARCHITECTURE.md)
  lib.rs              App setup, plugins, shortcuts and every command
  window.rs           Window placement, visibility, capture privacy
  hit.rs              Click-through hit testing and hover events
  drop.rs             Native drag-and-drop target (files, links, text)
  media.rs            Now-playing via the Windows media session
  audio.rs            System volume
  stats.rs            CPU, memory, battery, network, disk
  buddy.rs            The desktop pet's window and drag handling
  agents.rs           Agent endpoint (127.0.0.1:47823) and Claude Code hooks
  beta.rs             Test-build expiry and kill switch

scripts/build-beta.ps1   Builds the installer you send to friends
docs/                    Architecture and build/sharing documentation
```

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+Alt+Space` | Open / close the island |
| `Ctrl+Alt+H` | Screenshot line (the Clothesline) · change it in Settings → Hanging lines |
| `Ctrl+Alt+V` | Clipboard line (what you copied) · changeable |
| `Ctrl+Alt+L` | Both lines at once · changeable |
| `Ctrl+Alt+K` | Pick a colour from the screen |
| `Ctrl+Alt+T` | Quick-add a task |
| `Ctrl+Alt+P` | Play / pause media (falls back to the keyboard's media key, so it works with any player) |
| `Ctrl+Alt+B` | Let the pet roam / call it home |
| `Ctrl+Alt+M` | Minimize / restore the island |
| `Alt+1…9`, `Alt+0` | Switch folder / show all |
| `Ctrl+N` | New doc (in Library) |
| `Ctrl+F` | Search the stash |
| `Ctrl+,` | Settings |
| `Esc` | Close |

Dragging the pet out of the island with the mouse also lets it roam.

## Privacy

Everything is stored locally in your app-data folder. The only outbound network requests are link previews you explicitly trigger, and they can be turned off entirely in Settings → Privacy. No accounts, no analytics, no telemetry. The only other request is the optional test-build kill switch, which only exists in test builds.

## License

Not yet licensed — all rights reserved by the author for now.

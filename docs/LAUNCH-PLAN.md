# My Island: launch plan

## The decision

**Release it free, aim for popularity first, and add a paid Pro tier once people are using it.**

Not "free forever" and not "paid from day one". Free now, paid later, in that order.

### Why, from where you stand

- **You have no audience yet.** A paywall on an unknown app from an unknown name gets very few downloads, and a desktop utility lives or dies on word of mouth. Free removes the only reason not to try it.
- **The app is highly shareable.** A pill at the top of the screen, a pet that roams the desktop, agents answering from the notch: all of it looks great in a 20-second clip. That's your marketing, and it only spreads if people can install it in one click.
- **Money comes later, from a small share of heavy users.** In freemium desktop tools, a few percent of regular users typically pay (treat that as a rough guide, not a promise). A few percent of 5,000 users is real money; a few percent of 50 is nothing. So the first job is the 5,000.
- **Popularity is also a payoff.** It gets you a portfolio piece, a following, and options (sponsors, consulting, a job, a bigger product) that a few early sales wouldn't.
- **It's reversible in one direction only.** You can add Pro later. You can't take a free app away from people or win back users after a paywall chased them off.

### What to do about money in the meantime

Costs nothing to build, so do it from day one:
- A **"Support My Island"** link: GitHub Sponsors, Ko-fi or Buy Me a Coffee, in the About page and on the website.
- Optional small perk for supporters (a badge, an extra pet colour). No licensing system is needed for that.

### When and what Pro is

Start designing Pro once you see roughly **500+ people using it weekly**, not before. Until then licensing, payments and tax are work that doesn't pay for itself.

Likely shape, to confirm with what users actually ask for:
- **Free:** everything that makes it popular. Music, tasks, calendar, stash and clipboard, timer, notifications, the cat and dog, basic agent support.
- **Pro (one-time, about $15–25 as a starting guess, with an optional lower early-supporter price):** extras for people who live in it all day, such as more pets and accessories, theme and glass presets, longer clipboard and image history, advanced agent features.
- **One-time beats subscription** for a small utility. Users resist subscriptions for this kind of app.
- Payments through **Lemon Squeezy or Paddle**. They act as the seller and handle VAT and sales tax, so you don't have to register for it yourself.

## Before you launch: the checklist

**Must have**
1. **Code signing.** Without it Windows shows "Windows protected your PC", which stops a lot of people. Azure Trusted Signing is the cheapest route (roughly $10 a month); a normal certificate is the alternative. Plan a few days for identity verification.
2. **A public build, not a test build.** The current installers are time-limited test builds with a kill switch. The public build must be made without the test-expiry settings.
3. **Auto-update**, so fixes reach everyone. Tauri has an updater plugin (not added to the app yet); it needs its own signing key, kept safe.
4. **A website with a short demo video.** One page, one 30–60 second video of the island doing its thing, a download button, a privacy line ("no accounts, no analytics, nothing leaves your PC"). The video is the most important asset you'll make.
5. **Privacy policy and licence/terms** (short and plain). The app has no analytics, which is a selling point.
6. **A place for feedback:** GitHub Discussions or a Discord.
7. **Version 1.0.0**, and a one-minute test of install → onboarding → uninstall on a clean Windows user or virtual machine.

**Worth doing**
- A **"Copy diagnostics"** button in About, so users can send you details of a problem without you collecting any data automatically.
- Check the name. "My Island" is generic, so search for existing apps with it. Don't use "Dynamic Island" in the product name (Apple's term); it's fine to say "inspired by" in descriptions.
- The README currently talks about the code; write an end-user version for the download page.

## Launch sequence

| When | What |
|---|---|
| Week 0–1 | Public build, signing, updater, website and demo video |
| Week 2 | Closed beta with about 30 people (friends, colleagues, a few Reddit volunteers). Fix what they hit. |
| Week 3 | **Launch day**: Product Hunt, Show HN, Reddit (r/Windows11, r/windows, r/SideProject), a post on X/LinkedIn with the video. Be around all day to answer comments. |
| Weeks 4–8 | Ship weekly fixes, post short clips, ask users what they'd pay for |
| After ~500 weekly users | Introduce Pro |

**Measure** (without analytics, using only what is public): downloads per release, GitHub stars, website visits, support messages, "would you pay for…" answers from the beta group.

## Things to check yourself

- **Employer.** Your account is a company email (Conneqtion Group). Before a public, income-generating launch, check your employment contract's rules on side projects and IP, and tell them if required. It's much easier to sort out now than after launch.
- **Source code.** Keep the repository private for now; publish only installers. Open-sourcing is a one-way door, and you can't sell what's already free to copy. If community contributions matter to you later, revisit it.

## What I can do next

In order, if you agree:
1. Add the **auto-updater** and a **public-build configuration** (no test expiry).
2. Rewrite the **README into an end-user page** and draft the **website copy**.
3. Add a **"Support My Island" link** and a **"Copy diagnostics"** button to About.

Things only you can do: create the signing account, pick a domain and name, record the demo video, and open the Product Hunt and Reddit accounts.

---

# The zero-cost version (decided 25 October 2026)

Budget: **nothing** until the app has users. Everything below is free.

## Positioning (there are other apps like it)

Don't launch as "another Dynamic Island for Windows"; that's a crowded phrase. Lead with what the others don't do:
**"Your AI coding agents, your clipboard and your day, in the notch. With a pet."**
Developers using Claude Code, Codex, Cursor and similar tools are a small, reachable group that other island apps ignore. The pets are what make people share it. Test this with the demo video before launch: if strangers react to the agent clip, the angle works.

## Hosting, all free

| Need | Free option |
|---|---|
| Installers and updates | **GitHub Releases** on a public "releases only" repo. The source repo stays private. |
| Website | **GitHub Pages** (free `yourname.github.io/my-island` address; no domain needed yet) |
| Demo video | OBS Studio or ScreenToGif to record, Clipchamp or DaVinci Resolve to edit |
| Feedback | GitHub Discussions on the releases repo |
| Beta sign-up and key requests | Google Forms |

## How updates work (free)

1. You build a new version and upload it to GitHub Releases, with a small `latest.json` file saying "latest is 1.0.3, download from here".
2. The app checks that file at startup and about once a day.
3. If the version is newer, the island shows "Update available" with **Install**.
4. It downloads the update, **checks it was signed with your private update key** (the matching public key is built into the app, so nobody can push a fake update), installs it and restarts.
5. The update key is free to make. Keep a backup of it: if you lose it, existing users can't be updated automatically.

Counting users for free: GitHub shows **download counts per release** and stars. That's enough to start. Later, a free Cloudflare Worker can serve `latest.json` and count daily update checks without storing anything about users.

## The one thing that isn't free: code signing

A signed installer costs about $10 a month. For now, ship **unsigned**:
- Windows shows "Windows protected your PC". The download page needs a short, clear step: *More info → Run anyway*, with a screenshot.
- Early adopters (developers) mostly accept this. It will cost you some downloads.
- Buy signing at launch time, when real traffic is coming, not before.

## Beta, then Pro

**Beta: 26 Oct – 25 Nov (30 days), everything unlocked, free.**
- Public beta builds should **not hard-expire**. A beta that suddenly stops working loses people for good.
- Instead: show "Beta ends 25 Nov" in the app. After that date the app keeps working as **Free**, and Pro features lock.

**Founders: the first 100 (or 50, or 200) people get Pro free for life.**
- Free to run and free to give away. It also rewards early supporters and creates a reason to hurry.
- The app has no server, so it can't count for you. Do it with **license keys**:
  1. You generate a signed key for each founder (a small script, run on your PC, free).
  2. People request a key through a Google Form; you send it by email.
  3. The app checks the key **offline**, using a public key built into it. No server, no accounts, nothing leaves the PC.
  4. "First 100" is simply the number of keys you issue.
- The same key system works for paying customers later, with the sale handled by Lemon Squeezy or Paddle (they take a cut of each sale and charge no monthly fee).

## What to build, in this order

1. Auto-updater with a signed update key (free).
2. A single place in the code that answers "is this feature allowed?", **not locked yet**, so adding Pro later is a small change, not a rewrite.
3. Offline license-key check and key generator (build after the beta shows people use it).
4. The Pro lock itself, only after you've decided what's in Pro, using what beta users ask for.

## What goes in Pro: decide during the beta

Don't lock anything people already love. Good candidates: extra pets and accessories, theme and glass presets, longer clipboard and image history, advanced agent features. Ask beta users which of these they'd pay for before choosing.

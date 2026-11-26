# My Island website (island.thegrandeur.studio)

A landing page whose notch is the real app: `demo.html` runs the app's own code in an iframe with a
stand-in for Windows (`demo/controller.tsx`), and the page's scenes drive it.

## Run it

From the project folder (`F:\My Island`):

```
npm run site:dev      # http://localhost:5180
npm run site:build    # production files in website\dist
```

If the dev page ever shows a blank notch after many edits, stop the server (Ctrl+C) and start it
again: Vite's cache can go stale.

## Where the download count shows

Two places, both fed live by GitHub (no server of ours):

- the **hero**, in the line under the Download button (`src/sections/Hero.tsx`), e.g. "Free · Windows 10/11 · 1,240 downloads";
- the **final section** near the bottom, "Downloaded 1,240 times so far" (`src/sections/Rest.tsx`).

It adds up the downloads of the release file named `My-Island-Setup.exe` in
`Kousal29/my-island-releases` (in-app updates use differently named files, so they don't count).
**Until there are 25 downloads nothing is shown** (a small number looks like nobody uses it); change
`MIN_SHOW` in `src/downloads.tsx` to show it sooner. It is cached in the visitor's browser for
30 minutes. The number is also visible to you on the GitHub release page, next to each file.

## Hosting (free): Cloudflare Pages

The site is static files (`website\dist`), so any static host works. Cloudflare Pages is the best fit
because your domain is already on Cloudflare: free, unlimited bandwidth, automatic HTTPS, fast worldwide.

**Option A: upload by hand (simplest, nothing to connect)**

1. `npm run site:build` in `F:\My Island`.
2. Cloudflare dashboard → Workers & Pages → Create → Pages → **Upload assets** → name it
   (e.g. `my-island-site`) → drag in the `website\dist` folder → Deploy.
3. Open the project → **Custom domains** → Set up a domain → `island.thegrandeur.studio`.
   Cloudflare adds the DNS record for you; HTTPS is ready in a minute or two.
4. To update the site later: build again and, in the project, **Create new deployment** with the new `dist` folder.

**Option B: deploy from GitHub (automatic on every push)**

1. Put the project in a GitHub repo (the website needs the whole project, not just `website\`, because it
   reuses the app's pet drawings and notch code).
2. Cloudflare → Workers & Pages → Create → Pages → Connect to Git → pick the repo.
3. Build command `npm run site:build`, output directory `website/dist`.
4. Add the custom domain as above. Every push to `main` redeploys.

**Other free hosts** (if you ever move): GitHub Pages, Netlify, Vercel. Upload `website\dist`; no settings needed.

Before going live:

- Enable GitHub Sponsors for your account (github.com/sponsors) or change `SPONSOR_URL` in `src/ui.tsx`; the heart links go there.
- The Download button points at `.../releases/latest/download/My-Island-Setup.exe`, so publish the first release
  (`scriptselease.ps1 -Publish`) or the button gives a 404.
- Open the deployed site on a phone and a laptop once; use `?fps` to check smoothness.

## Things you may want to change

| What | Where |
|---|---|
| Download button address | `src/ui.tsx` (`DOWNLOAD_URL`): the newest release's `My-Island-Setup.exe` |
| Download counter | `src/downloads.tsx`: reads GitHub's public download count; hidden below `MIN_SHOW` (25) |
| Pets, chapters, copy | `src/sections/*.tsx` (the pet's name is in `Pets.tsx` and `demo/controller.tsx`) |
| Things that must pass over the notch (the cursor, the dragged PDF in chapter 03) | wrap them in `Overlay` (`src/desktop.tsx`): the notch is a fixed layer above the pinned story, so anything inside it is drawn underneath |
| What the notch shows in each part | `demo/controller.tsx` (scenes), claimed by sections through `src/notch.ts` |
| Phone / tablet layout | `src/site.css` (the `@media not all and (min-width: 1024px) and (pointer: fine)` block); chapters mark what a phone shows with `data-mobile` |

## Checking smoothness

Add `?fps` to the address (`http://localhost:5180/?fps`) for a small frame-rate meter in the corner
(average fps and the slowest frame over the last 4 seconds).

## How it's kept light

- The landing page doesn't load the app: pet colours and drawings come from `src/pet/palettes.ts`,
  `ParticleGlyph.tsx` and `PetSvg.tsx`, which have no app state.
- The app itself (about 150 KB compressed) loads only in the notch's iframe, and not at all on phones.
- Everything below the story loads in the background once the page is idle (`src/Below.tsx`).
- Libraries are split into long-cached files (see `manualChunks` in `vite.config.ts`).
- No blurred full-screen layers or backdrop blur; the scroll animations only move and fade.

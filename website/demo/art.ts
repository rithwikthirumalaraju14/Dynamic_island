/** Original cover art for the demo's tracks: drawn here as SVG, so there's nothing to license. */

const covers = [
  // Midnight Drive: a sunset over a city skyline
  `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1055"/><stop offset=".55" stop-color="#d4418e"/><stop offset="1" stop-color="#ff9a62"/></linearGradient></defs>
   <rect width="300" height="300" fill="url(#s)"/>
   <circle cx="150" cy="178" r="62" fill="#ffd66b" opacity=".92"/>
   <g fill="#ffd66b" opacity=".92">${[0, 1, 2, 3, 4].map((i) => `<rect x="80" y="${190 + i * 10}" width="140" height="${4 - i * 0.6}" fill="#2b1055" opacity=".9"/>`).join("")}</g>
   <path d="M0 238 h28 v-40 h22 v18 h18 v-52 h26 v34 h20 v-24 h24 v44 h18 v-30 h30 v50 h22 v-36 h24 v24 h20 v-44 h28 v74 H0z" fill="#16082e"/>
   <rect y="252" width="300" height="48" fill="#0d051c"/>`,
  // Paper Planes: soft blues with drifting planes
  `<defs><linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f3b5f"/><stop offset="1" stop-color="#5ec3ff"/></linearGradient></defs>
   <rect width="300" height="300" fill="url(#s)"/>
   <circle cx="230" cy="70" r="34" fill="#e7f6ff" opacity=".85"/>
   <g fill="#fff" opacity=".95"><path d="M60 170 l70 -28 l-24 44 l-10 -14z"/><path d="M150 110 l46 -18 l-16 29 l-7 -9z" opacity=".7"/><path d="M190 200 l36 -14 l-12 22 l-5 -7z" opacity=".55"/></g>
   <path d="M0 250 q75 -30 150 0 t150 0 V300 H0z" fill="#0a2740" opacity=".9"/>`,
  // Neon Bloom: violet geometry
  `<defs><radialGradient id="s" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="#8b7bff"/><stop offset="1" stop-color="#120c2e"/></radialGradient></defs>
   <rect width="300" height="300" fill="url(#s)"/>
   <g fill="none" stroke="#3fe0b0" stroke-width="3" opacity=".9"><circle cx="150" cy="140" r="70"/><circle cx="150" cy="140" r="44" stroke="#ff8fb8"/></g>
   <g fill="#fff">${[0, 60, 120, 180, 240, 300].map((a) => `<circle cx="${150 + 70 * Math.cos((a * Math.PI) / 180)}" cy="${140 + 70 * Math.sin((a * Math.PI) / 180)}" r="5"/>`).join("")}</g>
   <rect y="250" width="300" height="50" fill="#0b0720" opacity=".7"/>`,
];

export const albumArt = (i: number) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">${covers[i % covers.length]}</svg>`)}`;

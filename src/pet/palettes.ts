/**
 * The pets' colourways. Plain data with no app state, so the website's landing page can draw pets
 * without loading the app. (state/pet.ts re-exports these.)
 */
import type { PetKind } from "../state/settings";

export const PALETTES: Record<PetKind, { id: string; label: string; body: string; belly: string; ear: string; dark: string; spot?: string }[]> = {
  cat: [
    { id: "ginger", label: "Ginger", body: "#f6a94f", belly: "#ffe3bf", ear: "#ffb3c1", dark: "#c06c22", spot: "#e48a2c" },
    { id: "smoke", label: "Smoke", body: "#9aa3b5", belly: "#e7ebf2", ear: "#ffb3c1", dark: "#5e6678", spot: "#7d879b" },
    { id: "midnight", label: "Midnight", body: "#3a3a48", belly: "#5a5a6c", ear: "#ff9cb3", dark: "#1d1d26", spot: "#2c2c38" },
    { id: "snow", label: "Snow", body: "#f7f4ee", belly: "#ffffff", ear: "#ffc2cf", dark: "#b9b2a6", spot: "#e8e1d4" },
    { id: "calico", label: "Calico", body: "#fff1de", belly: "#ffffff", ear: "#ffb3c1", dark: "#8c5a34", spot: "#e58f3e" },
  ],
  dog: [
    { id: "golden", label: "Golden", body: "#e9b46a", belly: "#fff0d6", ear: "#c98a3f", dark: "#8c5a24" },
    { id: "choco", label: "Choco", body: "#8a5a3c", belly: "#d9b49a", ear: "#5c3a24", dark: "#3d261a" },
    { id: "shiba", label: "Shiba", body: "#e5873e", belly: "#fff6ea", ear: "#c46a26", dark: "#7a3f14" },
    { id: "husky", label: "Husky", body: "#8f9aab", belly: "#ffffff", ear: "#6c7688", dark: "#3c4350" },
    { id: "cream", label: "Cream", body: "#f6eadb", belly: "#ffffff", ear: "#e4cfb5", dark: "#9c8670" },
  ],
  // Pandas: `body` is the white fur, `dark` the ears, eye patches, arms and legs.
  panda: [
    { id: "classic", label: "Classic", body: "#f8f6f1", belly: "#ffffff", ear: "#2e2a35", dark: "#2e2a35" },
    { id: "cocoa", label: "Cocoa", body: "#f7efe7", belly: "#fffaf4", ear: "#6f4f3b", dark: "#6f4f3b" },
    { id: "plum", label: "Plum", body: "#fbf5f8", belly: "#ffffff", ear: "#4c3d63", dark: "#4c3d63" },
    { id: "sakura", label: "Sakura", body: "#fff7f9", belly: "#ffffff", ear: "#d9789a", dark: "#d9789a" },
  ],
  // Orbs: a glowing ball with a face. `body` is its colour.
  orb: [
    { id: "violet", label: "Violet", body: "#8b7bff", belly: "#c9c1ff", ear: "#5b4fd6", dark: "#3b2f9e" },
    { id: "mint", label: "Mint", body: "#3fe0b0", belly: "#b8f5e2", ear: "#1fa57f", dark: "#0f6b52" },
    { id: "sunset", label: "Sunset", body: "#ff9f6e", belly: "#ffd6bd", ear: "#e0703f", dark: "#9c3f17" },
    { id: "ice", label: "Ice", body: "#8fd3ff", belly: "#d9f1ff", ear: "#4fa3d8", dark: "#22618a" },
  ],
};

export const paletteOf = (kind: PetKind, id: string) => PALETTES[kind].find((p) => p.id === id) ?? PALETTES[kind][0];

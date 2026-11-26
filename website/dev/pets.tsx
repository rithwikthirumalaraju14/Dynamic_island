/** Pet gallery: every pet in every colourway and a few poses, for working on the drawings. */
import { createRoot } from "react-dom/client";
import { PetSvg } from "@app/pet/PetSvg";
import { PALETTES } from "@app/pet/palettes";
import type { PetKind } from "@app/state/settings";

const KINDS: PetKind[] = ["cat", "dog", "panda", "orb"];
const POSES = ["idle", "happy", "curious", "walk", "work", "sad", "love", "proud", "sleep"] as const;
const still = new URLSearchParams(location.search).has("still");
const only = new URLSearchParams(location.search).get("kind");

function Gallery() {
  return (
    <div style={{ display: "grid", gap: 18, padding: 18, fontFamily: "system-ui", color: "#9a9ab0", fontSize: 12 }}>
      <div style={{ display: "flex", gap: 22, alignItems: "end" }}>
        {KINDS.map((k) => (
          <div key={k} style={{ display: "flex", gap: 10, alignItems: "end" }}>
            {[24, 34, 52].map((sz) => (
              <div key={sz} style={{ width: sz, height: sz * 0.76, background: "#000", borderRadius: 6 }}>
                <PetSvg kind={k} pose="idle" palette={PALETTES[k][0]} accessory="none" variant="head" still />
              </div>
            ))}
          </div>
        ))}
      </div>
      {KINDS.filter((k) => !only || k === only).map((k) => (
        <div key={k} style={{ display: "flex", gap: 14, alignItems: "end", flexWrap: "wrap" }}>
          {PALETTES[k].map((p) => (
            <div key={p.id} style={{ width: 150, textAlign: "center" }}>
              <div style={{ width: 150, height: 126 }}>
                <PetSvg kind={k} pose="idle" palette={p} accessory="none" still={still} />
              </div>
              {p.label}
            </div>
          ))}
          {POSES.slice(1).map((pose) => (
            <div key={pose} style={{ width: 120, textAlign: "center" }}>
              <div style={{ width: 120, height: 100 }}>
                <PetSvg kind={k} pose={pose} palette={PALETTES[k][0]} accessory="none" still={still} />
              </div>
              {pose}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Gallery />);

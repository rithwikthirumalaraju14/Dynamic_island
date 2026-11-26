import { useRef } from "react";
import { ownWhileCentered, useGSAP } from "./motion";
import { claim, own, type Scene } from "./notch";

/** A plain (unpinned) section: while it's in the middle of the screen the notch shows `name`. */
export function useSectionScene<T extends HTMLElement>(id: string, name: Scene) {
  const ref = useRef<T>(null);
  useGSAP(() => {
    claim(id, name);
    if (ref.current) ownWhileCentered(ref.current, id, own);
  });
  return ref;
}

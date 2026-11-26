/**
 * Everything below the story: the pet scene, the cards, download and FAQ. Loaded in the
 * background right after the page appears (see App.tsx), so the first screen stays light.
 */
import { useEffect } from "react";
import { ScrollTrigger } from "./motion";
import { Everything, Light } from "./sections/Bento";
import { PetLeap, Pets } from "./sections/Pets";
import { Download, Faq } from "./sections/Rest";

export default function Below() {
  // Lazy sections change the page's height: let the scroll animations re-measure.
  useEffect(() => {
    const t = setTimeout(() => ScrollTrigger.refresh(), 150);
    return () => clearTimeout(t);
  }, []);
  return (
    <>
      <PetLeap />
      <Pets />
      <Light />
      <Everything />
      <Download />
      <Faq />
    </>
  );
}

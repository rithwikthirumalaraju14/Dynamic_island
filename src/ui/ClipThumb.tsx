import { convertFileSrc } from "@tauri-apps/api/core";
import { ImageOff } from "lucide-react";
import { useState } from "react";
import { isTauri } from "../lib/bridge";

/**
 * A saved clipboard image at card/icon size: its small copy (`<hash>.thumb.png`, made when it was
 * saved), falling back to the full image. Full screenshots are only decoded for the preview.
 * When neither can be shown (the file was deleted or moved), a quiet placeholder instead of a
 * broken picture.
 */
export function ClipThumb({ path, className, onFail }: { path: string; className?: string; onFail?: () => void }) {
  const thumb = path.replace(/\.png$/i, ".thumb.png");
  const [src, setSrc] = useState(thumb);
  const [missing, setMissing] = useState(false);
  if (missing)
    return (
      <span title="This picture isn't on the PC any more" className={`${className ?? ""} grid place-items-center bg-white/[0.06] text-ink-4`}>
        <ImageOff size={16} strokeWidth={1.8} />
      </span>
    );
  return (
    <img
      // In a browser (the website demo) paths are already URLs.
      src={isTauri ? convertFileSrc(src) : src}
      draggable={false}
      decoding="async"
      loading="lazy"
      onError={() => {
        if (src === thumb) return setSrc(path);
        setMissing(true);
        onFail?.();
      }}
      className={className}
    />
  );
}

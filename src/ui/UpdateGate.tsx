import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/bridge";
import { useEntitlements, useMustUpdate } from "../state/entitlements";
import { checkForUpdates, installUpdate, useUpdates } from "../state/updates";
import { Button } from "./primitives";

/**
 * Covers the open island when this version is below the minimum the author set in the remote
 * settings. Meant for serious problems only; the message is the author's own.
 */
export function UpdateGate() {
  const must = useMustUpdate();
  const note = useEntitlements((s) => s.remote.message);
  const { status, error } = useUpdates();
  const busy = status === "checking" || status === "downloading";
  return (
    <AnimatePresence>
      {must && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-50 grid place-items-center bg-island px-10 text-center">
          <div className="max-w-[360px]">
            <h2 className="font-display text-[20px] font-semibold tracking-tight">Please update My Island</h2>
            <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">{note ?? "This version is no longer supported. The update is quick and keeps your data."}</p>
            <div className="mt-5 flex justify-center gap-2">
              <Button tone="accent" disabled={busy} onClick={() => void (status === "ready" ? installUpdate() : checkForUpdates(true))}>
                {status === "ready" ? "Restart to update" : busy ? "Working…" : "Update now"}
              </Button>
              <Button onClick={() => void api.openUrl("https://github.com/Kousal29/my-island-releases/releases/latest")}>Download page</Button>
            </div>
            {status === "error" && <p className="mt-3 text-[11px] text-ink-3">{error}</p>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

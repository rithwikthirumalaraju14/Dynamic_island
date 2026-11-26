/**
 * Updates inside the notch: a slim bar along the bottom of the open island while an update is on
 * its way or waiting ("Restart"), or right after one ("See what's new"), and the sheet with the
 * release notes. Nobody has to dig through Settings to finish an update.
 */
import { AnimatePresence, motion } from "motion/react";
import { Check, Loader2, RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { api } from "../lib/bridge";
import { useSettings } from "../state/settings";
import { checkForUpdates, closeUpdateSheet, installUpdate, notesFor, openUpdateSheet, openWhatsNew, useUpdates } from "../state/updates";
import { Button, spring } from "./primitives";

const RELEASES = "https://github.com/Kousal29/my-island-releases/releases";

/** How tall the bar along the bottom of the open island is (the tab's content makes room for it). */
export const UPDATE_BAR_H = 36;

/** Whether the bottom bar has something to say. */
export const useUpdateBar = () => useUpdates((s) => s.status === "ready" || s.status === "downloading" || s.status === "available" || !!s.whatsNew);

const Dot = () => <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)] shadow-[0_0_8px_var(--accent)]" />;

/**
 * Along the bottom of the open island, only while there's news: the update on its way or waiting
 * (with Restart), or the version you were just updated to (with its notes).
 */
export function UpdateBar() {
  const { status, version, progress, whatsNew } = useUpdates();
  const show = useUpdateBar();
  const link = "rounded-full px-2.5 py-1 text-[11px] font-medium text-ink-3 hover:bg-white/8 hover:text-ink";
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key="bar"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={spring}
          className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-2.5 border-t border-white/[0.06] bg-island px-5"
          style={{ height: UPDATE_BAR_H }}
        >
          {status === "downloading" && (
            <motion.div className="absolute top-[-1px] left-0 h-px bg-[var(--accent)]" animate={{ width: `${progress * 100}%` }} transition={{ duration: 0.25 }} />
          )}
          <Dot />
          <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink-2">
            {status === "ready" ? (
              <>
                <span className="font-semibold text-ink">Version {version}</span> is ready to install
              </>
            ) : status === "downloading" ? (
              <>
                Downloading <span className="font-semibold text-ink">{version}</span> · {Math.round(progress * 100)}%
              </>
            ) : status === "available" ? (
              <>
                <span className="font-semibold text-ink">Version {version}</span> is available
              </>
            ) : (
              <>
                Updated to <span className="font-semibold text-ink">{whatsNew}</span>
              </>
            )}
          </span>
          {status === "ready" || status === "downloading" || status === "available" ? (
            <>
              <button onClick={openUpdateSheet} className={link}>
                What's new
              </button>
              {status !== "downloading" && (
                <motion.button whileTap={{ scale: 0.95 }} onClick={() => void installUpdate()} className="h-6 rounded-full bg-ink px-3 text-[11px] font-semibold text-black hover:bg-white">
                  {status === "ready" ? "Restart" : "Update"}
                </motion.button>
              )}
            </>
          ) : (
            <>
              <button onClick={() => void openWhatsNew(whatsNew!)} className={link}>
                See what's new
              </button>
              <button onClick={() => useUpdates.setState({ whatsNew: null })} aria-label="Dismiss" className="grid h-6 w-6 place-items-center rounded-full text-ink-4 hover:bg-white/8 hover:text-ink-2">
                <X size={12} />
              </button>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function NotesList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((t, i) => (
        <motion.li key={i} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 * i, duration: 0.2 }} className="flex gap-2 text-[11.5px] leading-snug text-ink-2">
          <Check size={12} className="mt-[2px] shrink-0 text-[var(--accent)]" />
          <span>{t}</span>
        </motion.li>
      ))}
    </ul>
  );
}

/** Over the open island: the waiting update with its notes and Restart, or what's new. */
export function UpdateSheet() {
  const { sheet, status, version, notes, progress, error } = useUpdates();
  const auto = useSettings((s) => s.autoUpdate);
  const [current, setCurrent] = useState("");
  useEffect(() => {
    void getVersion().then(setCurrent).catch(() => {});
  }, []);
  // Esc closes it (before the island's own Esc collapses everything).
  useEffect(() => {
    if (!sheet) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      closeUpdateSheet();
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [!!sheet]);

  const isUpdate = sheet?.kind === "update";
  const v = isUpdate ? version : sheet?.kind === "notes" ? sheet.version : null;
  const rn = v ? notesFor(v, isUpdate ? notes : null) : null;
  const busy = status === "downloading" || status === "checking";

  return (
    <AnimatePresence>
      {sheet && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={closeUpdateSheet}
          className="absolute inset-0 z-40 grid place-items-center bg-island/80 backdrop-blur-[2px]"
        >
          <motion.div
            initial={{ y: 8, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            transition={spring}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[calc(100%-56px)] w-[460px] flex-col rounded-2xl bg-[#121217] p-4 ring-1 ring-white/10"
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-semibold text-ink">
                  {isUpdate
                    ? status === "ready"
                      ? `Version ${version} is ready`
                      : status === "downloading"
                        ? `Downloading ${version}…`
                        : status === "error"
                          ? "Couldn't update"
                          : `Version ${version} is available`
                    : `What's new in ${v}`}
                </div>
                <div className="text-[11px] text-ink-3">
                  {isUpdate
                    ? status === "error"
                      ? (error ?? "Something went wrong.")
                      : `You're on ${current || "an older version"}. My Island closes for a moment and opens again by itself; everything you have stays.`
                    : (rn?.title ?? (rn?.date ? `Released ${rn.date}` : ""))}
                </div>
              </div>
              <button onClick={closeUpdateSheet} aria-label="Close" className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-white/8 hover:text-ink">
                <X size={14} />
              </button>
            </div>

            {isUpdate && status === "downloading" && (
              <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/10">
                <motion.div className="h-full rounded-full bg-[var(--accent)]" animate={{ width: `${progress * 100}%` }} transition={{ duration: 0.25 }} />
              </div>
            )}

            <div className="mt-3 min-h-0 flex-1 overflow-y-auto pr-1 [scrollbar-width:thin]">
              {isUpdate && rn?.title && <div className="mb-2 text-[11.5px] font-semibold text-ink">{rn.title}</div>}
              {rn ? <NotesList items={rn.items} /> : <div className="text-[11.5px] text-ink-3">Fixes and improvements.</div>}
            </div>

            <div className="mt-4 flex items-center gap-2">
              <button onClick={() => void api.openUrl(RELEASES)} className="text-[11px] text-ink-3 underline-offset-2 hover:text-ink-2 hover:underline">
                All release notes
              </button>
              <div className="flex-1" />
              {isUpdate ? (
                <>
                  <Button size="sm" tone="ghost" onClick={closeUpdateSheet}>
                    Later
                  </Button>
                  <Button size="sm" tone="accent" disabled={busy} onClick={() => void (status === "error" ? checkForUpdates(true) : installUpdate())}>
                    {busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={12} />}
                    {status === "ready" ? "Restart now" : status === "error" ? "Try again" : busy ? "Downloading…" : "Download and restart"}
                  </Button>
                </>
              ) : (
                <Button size="sm" tone="accent" onClick={closeUpdateSheet}>
                  Got it
                </Button>
              )}
            </div>
            {isUpdate && status === "ready" && auto && <div className="mt-2 text-right text-[10.5px] text-ink-4">Later is fine: it also installs by itself the next time My Island starts after a few days.</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

import { motion } from "motion/react";
import { Check, Loader2 } from "lucide-react";
import { useState } from "react";
import { cx } from "../../lib/util";
import { useEntitlements, hasPro } from "../../state/entitlements";
import { checkForUpdates, installUpdate, useUpdates } from "../../state/updates";
import { Button } from "../../ui/primitives";

const card = "flex items-center gap-3 rounded-2xl bg-white/[0.045] p-3 ring-1 ring-white/[0.06]";

/** "You're up to date" / download progress / "Restart to update", all in one row. */
export function UpdateRow() {
  const { status, version, progress, error } = useUpdates();
  const busy = status === "checking" || status === "downloading";
  const title =
    status === "ready" ? `Version ${version} is ready` : status === "downloading" ? `Downloading ${version}…` : status === "available" ? `Version ${version} is available` : status === "checking" ? "Checking for updates…" : status === "error" ? "Couldn't update" : "Updates";
  const sub =
    status === "ready" ? "Restart My Island to finish. It reopens by itself." : status === "downloading" ? `${Math.round(progress * 100)}%` : status === "uptodate" ? "You're on the latest version." : status === "error" ? (error ?? "Something went wrong.") : "New versions download quietly in the background.";
  return (
    <div className={card}>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-semibold text-ink">{title}</div>
        <div className="truncate text-[11px] text-ink-3">{sub}</div>
        {status === "downloading" && (
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
            <motion.div className="h-full rounded-full bg-[var(--accent)]" animate={{ width: `${progress * 100}%` }} transition={{ duration: 0.25 }} />
          </div>
        )}
      </div>
      {status === "ready" ? (
        <Button size="sm" tone="accent" onClick={() => void installUpdate()}>
          Restart to update
        </Button>
      ) : (
        <Button size="sm" disabled={busy} onClick={() => void checkForUpdates(true)}>
          {busy ? <Loader2 size={13} className="animate-spin" /> : status === "uptodate" ? <Check size={13} /> : null}
          {status === "error" ? "Try again" : "Check for updates"}
        </Button>
      )}
    </div>
  );
}

/**
 * Enter a license key. Hidden from regular users (tap the version number seven times in About,
 * or the remote settings turn `showUnlock` on once Pro is on sale). Shows the state once there's a key.
 */
export function LicenseRow({ reveal }: { reveal: boolean }) {
  const ent = useEntitlements();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const pro = hasPro(ent);
  if (!reveal && !ent.remote.showUnlock && !ent.license) return null;
  const apply = async () => {
    const info = await ent.setKey(text);
    setMsg(info.valid ? null : info.reason === "expired" ? "That key has expired." : "That isn't a valid key.");
    if (info.valid) setText("");
  };
  return (
    <div className={cx(card, "flex-col items-stretch gap-2")}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold text-ink">{pro ? "Pro is unlocked" : ent.license?.reason === "expired" ? "License expired" : "License key"}</div>
          <div className="truncate text-[11px] text-ink-3">
            {pro ? `${ent.license?.kind === "team" ? "Team key" : "Pro key"} · ${ent.license?.name}${ent.license?.expires ? ` · until ${ent.license.expires}` : ""}` : "Paste a key to unlock Pro."}
          </div>
        </div>
        {ent.license && (
          <Button size="sm" onClick={() => ent.clearKey()}>
            Remove
          </Button>
        )}
      </div>
      {!pro && (
        <div className="flex items-center gap-2">
          <input
            value={text}
            onChange={(e) => (setText(e.target.value), setMsg(null))}
            onKeyDown={(e) => e.key === "Enter" && text.trim() && void apply()}
            placeholder="MI1.…"
            spellCheck={false}
            className="h-8 min-w-0 flex-1 rounded-xl bg-white/[0.06] px-3 font-mono text-[11px] text-ink ring-1 ring-white/[0.08] outline-none placeholder:text-ink-4 focus:ring-white/25"
          />
          <Button size="sm" tone="accent" disabled={!text.trim()} onClick={() => void apply()}>
            Unlock
          </Button>
        </div>
      )}
      {msg && <div className="text-[11px] text-bad">{msg}</div>}
    </div>
  );
}

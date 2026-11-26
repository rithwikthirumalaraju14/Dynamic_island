/** Phone ⇄ PC: a QR code your phone scans to download files from this PC or send some back. */
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownToLine, ArrowUpFromLine, Copy, FolderOpen, MessageSquareText, Plus, Power, Send, Smartphone, Wifi, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, isTauri } from "../../lib/bridge";
import { cx } from "../../lib/util";
import { answerPhone, removePhoneText, sendTextToPhone, sharePhone, stopPhone, TransferLine, usePhone } from "../../state/phone";
import { kb } from "../../state/workshop";
import { ClearButton } from "./index";

export function PhoneTool() {
  const { files, link, status, error, log, asking, transfer, texts } = usePhone();
  const [draft, setDraft] = useState("");
  const sendText = () => {
    if (!draft.trim()) return;
    sendTextToPhone(draft);
    setDraft("");
  };
  // Opening the tool starts the link (for receiving, even with nothing to send).
  useEffect(() => {
    if (!usePhone.getState().link) void sharePhone(usePhone.getState().files);
  }, []);
  // Still no phone after a while: most often the Wi-Fi keeps devices apart. Say what to do.
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    setStuck(false);
    if (status !== "waiting") return;
    const t = setTimeout(() => setStuck(true), 20_000);
    return () => clearTimeout(t);
  }, [status, link?.url]);
  const restart = async () => {
    stopPhone();
    await new Promise((r) => setTimeout(r, 900));
    void sharePhone(usePhone.getState().files);
  };
  const add = async () => {
    const sel = await openDialog({ multiple: true }).catch(() => null);
    const paths = Array.isArray(sel) ? sel : sel ? [sel] : [];
    if (!paths.length) return;
    const more = await api.workshopProbe(paths);
    void sharePhone([...files, ...more.filter((m) => !files.some((f) => f.path === m.path))]);
  };
  const statusLine =
    status === "connected" ? { dot: "#3fe0b0", text: "Your phone is connected" } : status === "waiting" ? { dot: "#ffc24a", text: "Waiting for your phone…" } : { dot: "#77778a", text: error ?? "Off" };
  return (
    <div className="flex h-full min-h-0 gap-3">
      {/* the QR code */}
      <div className="flex w-[196px] shrink-0 flex-col items-center gap-2 rounded-2xl bg-white/[0.045] p-3 ring-1 ring-white/[0.06]">
        <div className="relative grid h-[150px] w-[150px] place-items-center overflow-hidden rounded-xl bg-white p-1.5">
          <AnimatePresence mode="wait">
            {link ? (
              <motion.img key={link.url} src={link.qr} alt="QR code for your phone" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="h-full w-full" style={{ imageRendering: "pixelated" }} />
            ) : (
              <motion.span key="off" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-black/35">
                <Smartphone size={34} />
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-2">
          <motion.span className="h-2 w-2 rounded-full" style={{ background: statusLine.dot }} animate={status === "waiting" ? { opacity: [1, 0.35, 1] } : { opacity: 1 }} transition={{ duration: 1.4, repeat: Infinity }} />
          {statusLine.text}
        </div>
        {link ? (
          <button
            title="Copy the link"
            onClick={() => void navigator.clipboard?.writeText(link.url).catch(() => {})}
            className="flex max-w-full items-center gap-1 truncate rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-ink-3 hover:text-ink-2"
          >
            <Copy size={10} className="shrink-0" /> <span className="truncate">{link.url.replace("http://", "")}</span>
          </button>
        ) : (
          <button onClick={() => void sharePhone(files)} className="rounded-full bg-ink px-3 py-1 text-[11px] font-semibold text-black">
            Start
          </button>
        )}
      </div>

      {/* what's going over */}
      <div className="scroll flex min-w-0 flex-1 flex-col gap-3 pr-0.5">
        <AnimatePresence>
          {asking && (
            <motion.div key="ask" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2.5 rounded-2xl bg-[var(--accent)]/[0.12] p-3 ring-1 ring-[var(--accent)]/30">
              <Smartphone size={16} className="shrink-0 text-[var(--accent-ink)]" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-semibold text-ink">{asking.device} wants to connect</div>
                <div className="text-[10.5px] text-ink-3">Only allow a phone you're holding.</div>
              </div>
              <button onClick={() => answerPhone(false)} className="rounded-full bg-white/[0.08] px-3 py-1 text-[11px] font-semibold text-ink-2 hover:bg-white/14">
                Deny
              </button>
              <button onClick={() => answerPhone(true)} className="rounded-full bg-ink px-3 py-1 text-[11px] font-semibold text-black hover:bg-white">
                Allow
              </button>
            </motion.div>
          )}
          {transfer && (
            <motion.div key="transfer" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-3 rounded-2xl bg-[#3fe0b0]/[0.08] p-3 ring-1 ring-[#3fe0b0]/25">
              <Smartphone size={16} className="shrink-0 text-[#3fe0b0]" />
              <TransferLine />
              <span className="tabular shrink-0 text-[12px] font-semibold text-[#3fe0b0]">
                {transfer.total ? `${Math.min(100, Math.round((transfer.done / transfer.total) * 100))}%` : "…"}
              </span>
            </motion.div>
          )}
          {stuck && !asking && (
            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-2xl bg-[#ffc24a]/10 p-3 ring-1 ring-[#ffc24a]/25">
              <div className="mb-1 text-[12px] font-semibold text-ink">Phone says “site can't be reached”?</div>
              <ol className="list-decimal space-y-0.5 pl-4 text-[11px] leading-relaxed text-ink-2">
                <li>Put the phone on the <b className="font-semibold text-ink">same Wi-Fi</b> as this PC (mobile data off).</li>
                <li>Office, hostel, PG and guest Wi-Fi often keep devices apart. Then turn on your <b className="font-semibold text-ink">phone's hotspot</b>, connect this PC to it, and press New link.</li>
              </ol>
              <button onClick={() => void restart()} className="mt-2 rounded-full bg-ink px-3 py-1 text-[11px] font-semibold text-black hover:bg-white">
                New link
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="text-[11.5px] leading-relaxed text-ink-3">
          Scan with your phone's camera. Your phone can <b className="font-semibold text-ink-2">download</b> what's below and <b className="font-semibold text-ink-2">send photos and files</b> to this PC. Same Wi-Fi only, nothing goes through the internet, and everything is <b className="font-semibold text-[#3fe0b0]">end-to-end encrypted</b>.
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">To your phone</span>
            <span className="flex items-center gap-1">
              {files.length > 1 && <ClearButton label="Clear all" confirm="Stop sharing these?" onConfirm={() => void sharePhone([])} />}
              <button onClick={() => void add()} className="flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10.5px] font-semibold text-ink-2 hover:bg-white/12">
                <Plus size={11} /> Add files
              </button>
            </span>
          </div>
          {files.length ? (
            <div className="space-y-1">
              {files.map((f) => (
                <motion.div layout key={f.path} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2 rounded-xl bg-white/[0.035] px-2 py-1.5">
                  <ArrowUpFromLine size={12} className="shrink-0 text-[var(--accent-ink)]" />
                  <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink">{f.name}</span>
                  <span className="tabular text-[10.5px] text-ink-3">{kb(f.bytes)}</span>
                  <button title="Remove" onClick={() => void sharePhone(files.filter((x) => x.path !== f.path))} className="grid h-5 w-5 place-items-center rounded-full text-ink-4 hover:bg-white/10 hover:text-ink-2">
                    <X size={11} />
                  </button>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 px-3 py-2.5 text-[11px] text-ink-4">Drag files onto the notch and drop on “To phone”, or add them here.</div>
          )}
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">Text to your phone</span>
            {texts.length > 1 && <ClearButton label="Clear all" confirm="Take them all off the phone?" onConfirm={() => (usePhone.setState({ texts: [] }), void api.phoneTexts([]))} />}
          </div>
          <div className="flex items-end gap-1.5 rounded-xl bg-white/[0.035] p-1.5 ring-1 ring-white/[0.05] focus-within:ring-[var(--accent)]/60">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (e.preventDefault(), sendText())}
              rows={draft.includes("\n") ? 3 : 1}
              placeholder="A message, a link, an address… (Ctrl+Enter sends)"
              className="min-h-[28px] min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1 text-[12px] text-ink outline-none placeholder:text-ink-4"
            />
            <button disabled={!draft.trim()} onClick={sendText} className="flex items-center gap-1 rounded-full bg-ink px-3 py-1 text-[11px] font-semibold text-black transition-opacity hover:bg-white disabled:opacity-30">
              <Send size={11} /> Send
            </button>
          </div>
          {texts.length > 0 && (
            <div className="mt-1.5 space-y-1">
              {texts.map((t, i) => (
                <div key={t} className="flex items-center gap-2 rounded-xl bg-white/[0.035] px-2 py-1.5">
                  <MessageSquareText size={12} className="shrink-0 text-[var(--accent-ink)]" />
                  <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink">{t}</span>
                  <button title="Take it off the phone" onClick={() => removePhoneText(i)} className="grid h-5 w-5 place-items-center rounded-full text-ink-4 hover:bg-white/10 hover:text-ink-2">
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="mt-1 text-[10.5px] text-ink-4">Your phone shows it with a Copy button. Text typed on the phone lands on this PC's clipboard.</div>
        </div>
        {log.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">Activity</span>
              <ClearButton label="Clear" confirm="Clear the list?" onConfirm={() => usePhone.setState({ log: [] })} />
            </div>
            <div className="space-y-0.5">
              {log.slice(0, 8).map((l) => (
                <div key={l.at + l.name} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-white/[0.04]">
                  {l.kind === "received" ? <ArrowDownToLine size={12} className="shrink-0 text-[#3fe0b0]" /> : l.kind === "text" ? <MessageSquareText size={12} className="shrink-0 text-[#3fe0b0]" /> : <Smartphone size={12} className="shrink-0 text-ink-3" />}
                  <span className="min-w-0 flex-1 truncate text-[11px] text-ink-2">
                    {l.kind === "received" ? "Got " : l.kind === "text" ? "Text, copied: " : "Phone downloaded "}
                    <span className="text-ink">{l.name}</span>
                  </span>
                  {l.kind === "text" && (
                    <button title="Copy again" onClick={() => void navigator.clipboard?.writeText(l.name).catch(() => {})} className="grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink">
                      <Copy size={12} />
                    </button>
                  )}
                  {l.path && l.kind === "received" && (
                    <button title="Show in folder" onClick={() => void api.revealPath(l.path!)} className="grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink">
                      <FolderOpen size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="mt-auto flex items-center gap-2 text-[10.5px] text-ink-4">
          <Wifi size={11} className="shrink-0" />
          <span className="flex-1">{isTauri ? "If Windows asks, allow My Island on private networks. Files from your phone go to Downloads › My Island." : "On your PC this uses your Wi-Fi."}</span>
          {link && (
            <button onClick={stopPhone} className={cx("flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-ink-3 hover:bg-white/10 hover:text-ink")}>
              <Power size={11} /> Stop
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

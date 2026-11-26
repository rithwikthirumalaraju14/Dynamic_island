/** A Workshop job that needs one thing from you first: which pages, a new order, a password or
 *  a watermark's text. Asked in one small card; Enter runs it, Esc puts it away. */
import { motion } from "motion/react";
import { Eye, EyeOff, FileText, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx } from "../../lib/util";
import { useWorkshop } from "../../state/workshop";
import { startJob } from "./index";

const WATERMARKS = ["CONFIDENTIAL", "DRAFT", "COPY", "DO NOT SHARE"];

export function AskCard() {
  const ask = useWorkshop((s) => s.ask);
  const [value, setValue] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setValue(ask?.choice.ask === "text" ? "CONFIDENTIAL" : "");
    setConfirm("");
    setTimeout(() => input.current?.select(), 60);
  }, [ask]);
  if (!ask) return null;
  const { action, choice, files } = ask;
  const kind = choice.ask!;
  const f = files[0];
  const pages = files.length === 1 ? f.pages : null;
  const what = files.length === 1 ? f.name : `${files.length} PDFs`;
  const title = {
    pages: choice.action === "pdf.remove" ? "Which pages should go?" : "Which pages do you want?",
    order: "Put the pages in this order",
    password: "This PDF's password",
    newPassword: "Choose a password to open it",
    text: "Watermark text",
  }[kind];
  const go = { "pdf.remove": "Remove pages", "pdf.keep": "Extract pages", "pdf.reorder": "Reorder", "pdf.unlock": "Unlock", "pdf.protect": "Protect", "pdf.watermark": "Add watermark" }[choice.action] ?? "Go";
  const mismatch = kind === "newPassword" && confirm.length > 0 && confirm !== value;
  const ready = value.trim().length > 0 && (kind !== "newPassword" || confirm === value);
  const close = () => useWorkshop.setState({ ask: null });
  const run = () => {
    if (!ready) return;
    const options = kind === "pages" || kind === "order" ? { ...choice.options, pages: value } : { ...choice.options, text: kind === "text" ? value.trim() : value };
    close();
    void startJob(action, { ...choice, ask: undefined, options }, files);
  };
  const secret = kind === "password" || kind === "newPassword";
  const field = (v: string, set: (s: string) => void, placeholder: string, ref?: React.Ref<HTMLInputElement>) => (
    <input
      ref={ref}
      value={v}
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") run();
        if (e.key === "Escape") (e.stopPropagation(), close());
      }}
      type={secret && !show ? "password" : "text"}
      placeholder={placeholder}
      spellCheck={false}
      className={cx("min-w-0 flex-1 rounded-xl bg-black/35 px-3 py-2 text-[12.5px] text-ink ring-1 outline-none placeholder:text-ink-4", mismatch && v === confirm ? "ring-[#ff6b6b]/60" : "ring-white/10 focus:ring-[var(--accent)]/70")}
    />
  );
  return (
    <motion.div
      initial={{ opacity: 0, y: -8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ type: "spring", stiffness: 420, damping: 30 }}
      className="space-y-2.5 rounded-2xl bg-[var(--accent)]/[0.09] p-3 ring-1 ring-[var(--accent)]/25"
    >
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/10 text-ink-2">
          <FileText size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold text-ink">{title}</div>
          <div className="truncate text-[10.5px] text-ink-3">
            {what}
            {pages ? ` · ${pages} pages` : ""}
          </div>
        </div>
        <button title="Cancel" onClick={close} className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink">
          <X size={14} />
        </button>
      </div>

      <div className="flex gap-1.5">
        {field(value, setValue, kind === "pages" ? `e.g. 1-3, 5${pages ? `  (1–${pages})` : ""}` : kind === "order" ? "e.g. 3, 1, 2" : kind === "text" ? "Your watermark" : "Password", input)}
        {secret && (
          <button title={show ? "Hide" : "Show"} onClick={() => setShow((s) => !s)} className="grid w-9 place-items-center rounded-xl bg-white/[0.06] text-ink-3 hover:text-ink">
            {show ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        )}
      </div>
      {kind === "newPassword" && <div className="flex pr-[42px]">{field(confirm, setConfirm, "Type it again")}</div>}
      {mismatch && <div className="text-[10.5px] text-[#ff8b8b]">The two passwords aren't the same.</div>}

      <div className="flex flex-wrap items-center gap-1.5">
        {kind === "text" &&
          WATERMARKS.map((w) => (
            <button key={w} onClick={() => setValue(w)} className={cx("rounded-full px-2.5 py-1 text-[10.5px] font-semibold ring-1 transition-colors", value === w ? "bg-white/14 text-ink ring-white/20" : "bg-white/[0.05] text-ink-3 ring-white/[0.06] hover:text-ink-2")}>
              {w}
            </button>
          ))}
        {kind === "order" && (
          <button onClick={() => setValue("reverse")} className="rounded-full bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-ink-2 hover:bg-white/12">
            Reverse all
          </button>
        )}
        {kind === "newPassword" && <span className="text-[10.5px] text-ink-4">Keep it safe: without it nobody can open the file, you included.</span>}
        <button disabled={!ready} onClick={run} className="ml-auto rounded-full bg-ink px-3.5 py-1.5 text-[11.5px] font-semibold text-black transition-colors hover:bg-white disabled:opacity-35">
          {go}
        </button>
      </div>
    </motion.div>
  );
}

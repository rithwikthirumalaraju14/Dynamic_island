/**
 * The one switcher for the parts of a tab (Plan: Agenda · Tasks · Calendar, Library: Saved ·
 * Clipboard · Docs, Tools: Files · Phone…): a small centred pill with a sliding highlight. Every
 * tab uses this, so they all look and feel the same.
 */
import { motion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "../lib/util";
import { spring } from "./primitives";

export interface SubTab<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  /** A little count or dot on the icon. */
  badge?: ReactNode;
}

/** Height of the row the switcher sits in (page px). */
export const SUB_TABS_H = 46;

export function SubTabs<T extends string>({ tabs, value, onChange, layoutId }: { tabs: SubTab<T>[]; value: T; onChange: (id: T) => void; layoutId: string }) {
  return (
    <div className="flex items-center justify-center" style={{ height: SUB_TABS_H }}>
      <div role="tablist" className="flex gap-0.5 rounded-full bg-white/[0.05] p-0.5 ring-1 ring-white/[0.05]">
        {tabs.map((t) => {
          const on = t.id === value;
          return (
            <motion.button
              key={t.id}
              role="tab"
              aria-selected={on}
              whileTap={{ scale: 0.95 }}
              onClick={() => onChange(t.id)}
              className={cx("focus-ring relative flex h-7 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium outline-none transition-colors", on ? "text-ink" : "text-ink-3 hover:text-ink-2")}
            >
              {on && <motion.span layoutId={layoutId} transition={spring} className="absolute inset-0 rounded-full bg-white/12" />}
              <span className="relative">
                <t.icon size={13} />
                {t.badge}
              </span>
              <span className="relative">{t.label}</span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

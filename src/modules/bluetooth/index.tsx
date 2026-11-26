/**
 * Bluetooth devices and their battery, drawn like Apple's Batteries widget: each device's icon
 * inside a thin ring that fills with its charge. Quiet, legible, no chunky bars.
 */
import { motion } from "motion/react";
import { Bluetooth, BluetoothConnected, Headphones, Keyboard, Mouse, Settings2, Speaker, Watch } from "lucide-react";
import { api } from "../../lib/bridge";
import { LOW_BATTERY, useDevices, type BtDevice } from "../../state/devices";
import { spring } from "../../ui/primitives";
import type { IslandModule } from "../types";

/** A best guess at what the device is, from its name. */
function deviceType(d: BtDevice): { icon: typeof Bluetooth; label: string } {
  const n = d.name.toLowerCase();
  if (/mouse|mx master|trackpad/.test(n)) return { icon: Mouse, label: "Mouse" };
  if (/keyboard|keys/.test(n)) return { icon: Keyboard, label: "Keyboard" };
  if (/watch|band|fit/.test(n)) return { icon: Watch, label: "Wearable" };
  if (/speaker|clip|flip|charge|boom|soundlink|echo/.test(n)) return { icon: Speaker, label: "Speaker" };
  if (/bud|pod|air|head|ear|enco|wh-|wf-|jabra|beats|sony|bose|jbl/.test(n)) return { icon: Headphones, label: "Headphones" };
  return { icon: d.connected ? BluetoothConnected : Bluetooth, label: "Bluetooth device" };
}

export const deviceIcon = (d: BtDevice) => deviceType(d).icon;

const ringColor = (b: number) => (b <= LOW_BATTERY ? "#ff5f57" : b <= 30 ? "#ffcc4d" : "#34c759");

/** The charge as a ring around an icon (or just the ring, in the pill). */
export function BatteryRing({ level, off, size = 22, icon: I }: { level: number | null; off?: boolean; size?: number; icon?: typeof Bluetooth }) {
  const stroke = Math.max(2, size / 11);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = level === null ? 0 : Math.max(0, Math.min(100, level)) / 100;
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.1)" strokeWidth={stroke} />
        {!off && level !== null && (
          <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={ringColor(level)} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v) }} transition={{ type: "spring", stiffness: 90, damping: 20 }} />
        )}
      </svg>
      <span className="absolute inset-0 grid place-items-center text-ink-2">{I ? <I size={size * 0.4} strokeWidth={1.7} /> : <Bluetooth size={size * 0.46} strokeWidth={1.8} className={off ? "text-ink-4" : ""} />}</span>
    </span>
  );
}

function ConnectedDevice({ d }: { d: BtDevice }) {
  const t = deviceType(d);
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex flex-col items-center gap-2 rounded-[20px] px-3 pt-4 pb-3.5 text-center" style={{ background: "linear-gradient(180deg, rgb(255 255 255 / 0.055), rgb(255 255 255 / 0.025))", boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.06), inset 0 0 0 1px rgb(255 255 255 / 0.05)" }}>
      <BatteryRing level={d.battery} size={64} icon={t.icon} />
      <div className="tabular text-[20px] leading-none font-semibold text-ink">{d.battery !== null ? `${d.battery}%` : "—"}</div>
      <div className="w-full min-w-0">
        <div className="truncate text-[12px] font-semibold text-ink-2">{d.name}</div>
        <div className="text-[10.5px] text-ink-3">{d.battery !== null ? t.label : "Battery not reported"}</div>
      </div>
    </motion.div>
  );
}

function BluetoothView() {
  const { devices, loaded } = useDevices();
  const connected = devices.filter((d) => d.connected);
  const paired = devices.filter((d) => !d.connected);
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center px-1">
        <span className="text-[13px] font-semibold">{connected.length ? `${connected.length} connected` : loaded ? "Nothing connected" : "Looking for devices…"}</span>
        <button onClick={() => void api.openUrl("ms-settings:bluetooth")} className="ml-auto flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium text-ink-3 hover:bg-white/8 hover:text-ink">
          <Settings2 size={12} /> Bluetooth settings
        </button>
      </div>
      <div className="scroll fade-y -my-1 min-h-0 flex-1 space-y-4 py-1 pr-1">
        {connected.length > 0 ? (
          <div className="grid grid-cols-3 gap-2">
            {connected.map((d) => (
              <ConnectedDevice key={d.name} d={d} />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <BatteryRing level={null} off size={48} />
            <div className="text-[12.5px] font-semibold text-ink-2">No Bluetooth devices connected</div>
            <div className="text-[11px] text-ink-3">Turn on your earbuds or mouse; they appear here with their battery.</div>
          </div>
        )}
        {paired.length > 0 && (
          <section>
            <div className="px-1 pb-1.5 text-[11.5px] font-semibold text-ink-3">Other devices</div>
            <div className="overflow-hidden rounded-[16px] [&>*+*]:border-t [&>*+*]:border-white/[0.05]" style={{ background: "rgb(255 255 255 / 0.03)" }}>
              {paired.map((d) => {
                const I = deviceType(d).icon;
                return (
                  <div key={d.name} className="flex items-center gap-3 px-3 py-2">
                    <I size={15} strokeWidth={1.7} className="shrink-0 text-ink-3" />
                    <span className="min-w-0 flex-1 truncate text-[12px] text-ink-2">{d.name}</span>
                    <span className="text-[10.5px] text-ink-4">Not connected</span>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
      <p className="px-1 text-[11px] leading-snug text-ink-3">Battery comes from Windows, the same as Settings → Bluetooth & devices. Some devices only report it while connected.</p>
    </div>
  );
}

export const bluetoothModule: IslandModule = {
  id: "bluetooth",
  title: "Bluetooth",
  icon: Bluetooth,
  size: { w: 640, h: 420 },
  View: BluetoothView,
  description: "Your Bluetooth devices and their battery, with a heads-up when one runs low.",
};
